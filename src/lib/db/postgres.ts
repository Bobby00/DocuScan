// PostgreSQL database adapter.
//
// Uses node-postgres (`pg`) with DATABASE_URL from env. Reads/writes go
// directly to Postgres (no Supabase). Table/column names match the spec's
// snake_case schema (section 4) so migrations can be shared.
//
// pg is lazy-loaded to avoid bundling Node.js-only code in the browser.
// The Pool instance is passed in from the caller (index.ts), which only
// imports pg when DATABASE_PROVIDER=postgres.

import { BaseDatabaseAdapter } from "./adapter";
import type {
  Document,
  GuestIdentity,
  Page,
  QuotaBalance,
  ScanConsumeResult,
} from "./types";

const databaseUrl =
  (typeof process !== "undefined" &&
    (process.env as Record<string, string | undefined>).DATABASE_URL) ||
  "";

export class PostgresDatabaseAdapter extends BaseDatabaseAdapter {
  private pool: any = null;

  constructor(pool?: any) {
    super();
    if (pool) {
      this.pool = pool;
    }
  }

  private async client<T>(fn: (c: any) => Promise<T>): Promise<T> {
    if (!this.pool) {
      throw new Error("PostgreSQL pool not initialized");
    }
    const c = await this.pool.connect();
    try {
      return await fn(c);
    } finally {
      c.release();
    }
  }

  // ----- Guest identity -----
  async getGuestByToken(token: string): Promise<GuestIdentity | null> {
    return this.client(async (c) => {
      const { rows } = await c.query(
        "SELECT * FROM guest_identities WHERE token_hash = $1 LIMIT 1",
        [token]
      );
      if (!rows[0]) return null;
      return this.mapGuest(rows[0]);
    });
  }

  async createGuestIdentity(guest: {
    token_hash: string;
    fingerprint_hash?: string;
    ip_hash?: string;
    cluster_id?: string;
  }): Promise<GuestIdentity> {
    return this.client(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO guest_identities
          (token_hash, fingerprint_hash, ip_hash, cluster_id)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [
          guest.token_hash,
          guest.fingerprint_hash ?? null,
          guest.ip_hash ?? null,
          guest.cluster_id ?? null,
        ]
      );
      return this.mapGuest(rows[0]);
    });
  }

  async updateGuestLastSeen(guestId: string): Promise<void> {
    await this.client(async (c) => {
      await c.query(
        "UPDATE guest_identities SET last_seen_at = NOW() WHERE id = $1",
        [guestId]
      );
    });
  }

  // ----- Quota -----
  async getQuotaBalance(
    ownerId: string | null,
    guestId: string | null
  ): Promise<QuotaBalance> {
    const id = guestId ?? ownerId;
    if (!id) {
      return { balance: 0, tier: "guest", next_reset: null, chip: "red" };
    }
    return this.client(async (c) => {
      const { rows } = await c.query(
        "SELECT COALESCE(SUM(delta), 0) AS balance FROM quota_ledger WHERE guest_id = $1",
        [id]
      );
      return this.chipForBalance(Number(rows[0]?.balance ?? 0));
    });
  }

  async consumeScan(
    ownerId: string | null,
    guestId: string | null,
    idempotencyKey: string
  ): Promise<ScanConsumeResult> {
    return this.client(async (c) => {
      const existing = await c.query(
        "SELECT 1 FROM quota_ledger WHERE idempotency_key = $1 LIMIT 1",
        [idempotencyKey]
      );
      if (existing.rows[0]) {
        const bal = await this.getQuotaBalance(ownerId, guestId);
        return { consumed: true, balance_after: bal.balance, reason: "idempotent" };
      }
      await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [guestId ?? ownerId]);
      const balBefore = await this.getQuotaBalance(ownerId, guestId);
      if (balBefore.balance <= 0) {
        return { consumed: false, balance_after: 0, reason: "insufficient" };
      }
      await c.query(
        `INSERT INTO quota_ledger
          (owner_id, guest_id, delta, reason, idempotency_key)
         VALUES ($1, $2, -1, 'scan_consume', $3)`,
        [ownerId, guestId, idempotencyKey]
      );
      const balAfter = await this.getQuotaBalance(ownerId, guestId);
      return { consumed: true, balance_after: balAfter.balance, reason: "scan_consume" };
    });
  }

  async grantScans(
    ownerId: string | null,
    guestId: string | null,
    delta: number,
    reason: "guest_grant" | "monthly_grant" | "signup_bonus" | "referral_reward" | "plan_grant" | "scan_consume" | "scan_refund",
    idempotencyKey: string
  ): Promise<void> {
    await this.client(async (c) => {
      await c.query(
        `INSERT INTO quota_ledger
          (owner_id, guest_id, delta, reason, idempotency_key)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (idempotency_key) DO NOTHING`,
        [ownerId, guestId, delta, reason, idempotencyKey]
      );
    });
  }

  // ----- Documents -----
  async listDocuments(
    ownerId: string | null,
    guestId: string | null
  ): Promise<Document[]> {
    return this.client(async (c) => {
      const { rows } = await c.query(
        `SELECT * FROM documents
         WHERE owner_id = $1 AND guest_id = $2 AND deleted_at IS NULL
         ORDER BY created_at DESC`,
        [ownerId ?? "", guestId ?? ""]
      );
      return rows.map((r: any) => this.mapDocument(r));
    });
  }

  async getDocument(id: string): Promise<Document | null> {
    return this.client(async (c) => {
      const { rows } = await c.query("SELECT * FROM documents WHERE id = $1", [id]);
      if (!rows[0]) return null;
      return this.mapDocument(rows[0]);
    });
  }

  async createDocument(doc: Omit<Document, "id" | "created_at" | "updated_at">): Promise<Document> {
    return this.client(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO documents
          (owner_id, guest_id, title, title_source, page_count, content_type, tags, is_favorite)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING *`,
        [
          doc.owner_id,
          doc.guest_id,
          doc.title,
          doc.title_source,
          doc.page_count,
          doc.content_type ?? null,
          doc.tags,
          doc.is_favorite,
        ]
      );
      return this.mapDocument(rows[0]);
    });
  }

  async updateDocument(
    id: string,
    patch: Partial<Pick<Document, "title" | "tags" | "is_favorite" | "content_type" | "owner_id" | "guest_id">>
  ): Promise<Document> {
    return this.client(async (c) => {
      const { rows } = await c.query(
        `UPDATE documents
         SET title = COALESCE($2, title),
             tags = COALESCE($3, tags),
             is_favorite = COALESCE($4, is_favorite),
             content_type = COALESCE($5, content_type),
             owner_id = COALESCE($6, owner_id),
             guest_id = COALESCE($7, guest_id),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [id, patch.title ?? null, patch.tags ?? null, patch.is_favorite ?? null, patch.content_type ?? null, patch.owner_id ?? null, patch.guest_id ?? null]
      );
      if (!rows[0]) throw new Error(`Document ${id} not found`);
      return this.mapDocument(rows[0]);
    });
  }

  async deleteDocument(id: string): Promise<void> {
    await this.client(async (c) => {
      await c.query("UPDATE documents SET deleted_at = NOW() WHERE id = $1", [id]);
    });
  }

  // ----- Pages -----
  async listPages(documentId: string): Promise<Page[]> {
    return this.client(async (c) => {
      const { rows } = await c.query(
        "SELECT * FROM pages WHERE document_id = $1 ORDER BY idx ASC",
        [documentId]
      );
      return rows.map((r: any) => this.mapPage(r));
    });
  }

  async getPage(id: string): Promise<Page | null> {
    return this.client(async (c) => {
      const { rows } = await c.query("SELECT * FROM pages WHERE id = $1", [id]);
      if (!rows[0]) return null;
      return this.mapPage(rows[0]);
    });
  }

  async createPage(page: Omit<Page, "id" | "created_at" | "updated_at">): Promise<Page> {
    return this.client(async (c) => {
      const { rows } = await c.query(
        `INSERT INTO pages
          (document_id, idx, ocr_engine, ocr_text_original, ocr_text_cleaned,
           words, page_confidence, language, content_type, was_forced, locked,
           image_path, image_expires_at, ledger_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING *`,
        [
          page.document_id,
          page.idx,
          page.ocr_engine,
          page.ocr_text_original,
          page.ocr_text_cleaned,
          JSON.stringify(page.words),
          page.page_confidence,
          page.language,
          page.content_type ?? null,
          page.was_forced,
          page.locked,
          page.image_path,
          page.image_expires_at,
          page.ledger_id,
        ]
      );
      return this.mapPage(rows[0]);
    });
  }

  async updatePageText(
    id: string,
    patch: Partial<Pick<Page, "ocr_text_cleaned" | "page_confidence" | "content_type">>
  ): Promise<Page> {
    return this.client(async (c) => {
      const { rows } = await c.query(
        `UPDATE pages
         SET ocr_text_cleaned = COALESCE($2, ocr_text_cleaned),
             page_confidence = COALESCE($3, page_confidence),
             content_type = COALESCE($4, content_type),
             updated_at = NOW()
         WHERE id = $1
         RETURNING *`,
        [
          id,
          patch.ocr_text_cleaned ?? null,
          patch.page_confidence ?? null,
          patch.content_type ?? null,
        ]
      );
      if (!rows[0]) throw new Error(`Page ${id} not found`);
      return this.mapPage(rows[0]);
    });
  }

  // ----- Health -----
  async healthcheck(): Promise<boolean> {
    try {
      await this.client(async (c) => {
        await c.query("SELECT 1");
      });
      return true;
    } catch {
      return false;
    }
  }

  // ----- Mapping helpers -----
  private mapGuest(row: any): GuestIdentity {
    return {
      id: row.id,
      token_hash: row.token_hash,
      fingerprint_hash: row.fingerprint_hash ?? null,
      ip_hash: row.ip_hash ?? null,
      cluster_id: row.cluster_id ?? null,
      last_seen_at: row.last_seen_at ?? null,
      created_at: row.created_at,
    };
  }

  private mapDocument(row: any): Document {
    return {
      id: row.id,
      owner_id: row.owner_id ?? null,
      guest_id: row.guest_id ?? null,
      title: row.title,
      title_source: row.title_source ?? "auto",
      page_count: row.page_count ?? 1,
      content_type: row.content_type ?? undefined,
      tags: row.tags ?? [],
      is_favorite: row.is_favorite ?? false,
      deleted_at: row.deleted_at ?? null,
      purge_after: row.purge_after ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  private mapPage(row: any): Page {
    return {
      id: row.id,
      document_id: row.document_id,
      idx: row.idx ?? 0,
      ocr_engine: row.ocr_engine ?? "unknown",
      ocr_text_original: row.ocr_text_original ?? "",
      ocr_text_cleaned: row.ocr_text_cleaned ?? null,
      words: typeof row.words === "string" ? JSON.parse(row.words) : (row.words ?? []),
      page_confidence: row.page_confidence ?? 0,
      language: row.language ?? "eng",
      content_type: row.content_type ?? undefined,
      was_forced: row.was_forced ?? false,
      locked: row.locked ?? false,
      image_path: row.image_path ?? null,
      image_expires_at: row.image_expires_at ?? null,
      ledger_id: row.ledger_id ?? null,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  private chipForBalance(balance: number): QuotaBalance {
    let chip: QuotaBalance["chip"] = "ok";
    if (balance <= 1) chip = "red";
    else if (balance <= 2) chip = "amber";
    return { balance, tier: "guest", next_reset: null, chip };
  }
}
