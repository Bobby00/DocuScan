// In-memory database adapter.
//
// Useful for local development, testing, and the client-only web/PWA mode
// where no backend is required yet. All data lives in RAM and resets on
// reload — intentionally simple so the DB interface can be exercised end-to-
// end before any provider is wired up.

import { BaseDatabaseAdapter } from "./adapter";
import type {
  Document,
  GuestIdentity,
  Page,
  QuotaBalance,
  QuotaLedgerEntry,
  ScanConsumeResult,
} from "./types";

const now = () => new Date().toISOString();

function genId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export class MemoryDatabaseAdapter extends BaseDatabaseAdapter {
  private guests = new Map<string, GuestIdentity>();
  private documents = new Map<string, Document>();
  private pages = new Map<string, Page>();
  private ledger: QuotaLedgerEntry[] = [];

  private guestScans = new Map<string, number>(); // guestId -> used count

  // ----- Guest identity -----
  async getGuestByToken(token: string): Promise<GuestIdentity | null> {
    for (const g of this.guests.values()) {
      if (g.token_hash === token) return { ...g };
    }
    return null;
  }

  async createGuestIdentity(guest: {
    token_hash: string;
    fingerprint_hash?: string;
    ip_hash?: string;
    cluster_id?: string;
  }): Promise<GuestIdentity> {
    const id = genId();
    const g: GuestIdentity = {
      id,
      token_hash: guest.token_hash,
      fingerprint_hash: guest.fingerprint_hash ?? null,
      ip_hash: guest.ip_hash ?? null,
      cluster_id: guest.cluster_id ?? null,
      last_seen_at: null,
      created_at: now(),
    };
    this.guests.set(id, g);
    this.guestScans.set(id, 0);
    return { ...g };
  }

  async updateGuestLastSeen(guestId: string): Promise<void> {
    const g = this.guests.get(guestId);
    if (g) {
      g.last_seen_at = now();
      this.guests.set(guestId, g);
    }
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
    const used = this.guestScans.get(id) ?? 0;
    const limit = 5; // GUEST_SCAN_LIMIT default
    const left = Math.max(0, limit - used);
    let chip: QuotaBalance["chip"] = "ok";
    if (left <= 1) chip = "red";
    else if (left <= 2) chip = "amber";
    return {
      balance: left,
      tier: "guest",
      next_reset: null,
      chip,
    };
  }

  async consumeScan(
    ownerId: string | null,
    guestId: string | null,
    idempotencyKey: string
  ): Promise<ScanConsumeResult> {
    const id = guestId ?? ownerId;
    if (!id) {
      return { consumed: false, balance_after: 0, reason: "no owner" };
    }
    // Idempotency: same key is a no-op
    const already = this.ledger.find((e) => e.idempotency_key === idempotencyKey);
    if (already) {
      const bal = await this.getQuotaBalance(ownerId, guestId);
      return { consumed: true, balance_after: bal.balance, reason: "idempotent" };
    }
    const before = await this.getQuotaBalance(ownerId, guestId);
    if (before.balance <= 0) {
      return { consumed: false, balance_after: 0, reason: "insufficient" };
    }
    const used = this.guestScans.get(id) ?? 0;
    this.guestScans.set(id, used + 1);
    const entry: QuotaLedgerEntry = {
      id: genId(),
      owner_id: ownerId,
      guest_id: guestId,
      delta: -1,
      reason: "scan_consume",
      ref_id: null,
      idempotency_key: idempotencyKey,
      period: null,
      created_at: now(),
    };
    this.ledger.push(entry);
    const after = await this.getQuotaBalance(ownerId, guestId);
    return { consumed: true, balance_after: after.balance, reason: "scan_consume" };
  }

  async grantScans(
    ownerId: string | null,
    guestId: string | null,
    delta: number,
    reason: QuotaLedgerEntry["reason"],
    idempotencyKey: string
  ): Promise<void> {
    const id = guestId ?? ownerId;
    if (!id) return;
    const already = this.ledger.find((e) => e.idempotency_key === idempotencyKey);
    if (already) return;
    const entry: QuotaLedgerEntry = {
      id: genId(),
      owner_id: ownerId,
      guest_id: guestId,
      delta,
      reason,
      ref_id: null,
      idempotency_key: idempotencyKey,
      period: null,
      created_at: now(),
    };
    this.ledger.push(entry);
    // For grants, adjust the used counter inversely
    if (delta > 0) {
      const used = this.guestScans.get(id) ?? 0;
      this.guestScans.set(id, Math.max(0, used - delta));
    }
  }

  // ----- Documents -----
  async listDocuments(
    ownerId: string | null,
    guestId: string | null
  ): Promise<Document[]> {
    return Array.from(this.documents.values()).filter(
      (d) => d.owner_id === ownerId && d.guest_id === guestId && !d.deleted_at
    );
  }

  async getDocument(id: string): Promise<Document | null> {
    const d = this.documents.get(id);
    return d ? { ...d } : null;
  }

  async createDocument(doc: Omit<Document, "id" | "created_at" | "updated_at">): Promise<Document> {
    const id = genId();
    const d: Document = {
      ...doc,
      id,
      created_at: now(),
      updated_at: now(),
    };
    this.documents.set(id, d);
    return { ...d };
  }

  async updateDocument(
    id: string,
    patch: Partial<Pick<Document, "title" | "tags" | "is_favorite" | "content_type">>
  ): Promise<Document> {
    const d = this.documents.get(id);
    if (!d) throw new Error(`Document ${id} not found`);
    const updated: Document = { ...d, ...patch, updated_at: now() };
    this.documents.set(id, updated);
    return { ...updated };
  }

  async deleteDocument(id: string): Promise<void> {
    const d = this.documents.get(id);
    if (!d) return;
    d.deleted_at = now();
    this.documents.set(id, d);
  }

  // ----- Pages -----
  async listPages(documentId: string): Promise<Page[]> {
    return Array.from(this.pages.values()).filter(
      (p) => p.document_id === documentId
    );
  }

  async getPage(id: string): Promise<Page | null> {
    const p = this.pages.get(id);
    return p ? { ...p } : null;
  }

  async createPage(page: Omit<Page, "id" | "created_at" | "updated_at">): Promise<Page> {
    const id = genId();
    const p: Page = {
      ...page,
      id,
      created_at: now(),
      updated_at: now(),
    };
    this.pages.set(id, p);
    return { ...p };
  }

  async updatePageText(
    id: string,
    patch: Partial<Pick<Page, "ocr_text_cleaned" | "page_confidence" | "content_type">>
  ): Promise<Page> {
    const p = this.pages.get(id);
    if (!p) throw new Error(`Page ${id} not found`);
    const updated: Page = { ...p, ...patch, updated_at: now() };
    this.pages.set(id, updated);
    return { ...updated };
  }

  // ----- Health -----
  async healthcheck(): Promise<boolean> {
    return true;
  }
}
