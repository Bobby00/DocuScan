// Supabase database adapter.
//
// Reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY from
// env. All reads/writes go through Supabase with RLS, so clients can only
// touch their own rows (per spec section 5 / RLS rules).
//
// Uses the admin-style pattern here for simplicity in v1: the client is
// created with the anon key and relies on RLS. For guest operations (no
// auth session), a service-role key would normally be used server-side;
// in this web-first pass the guest quota is enforced in-memory client-side
// and Synced to Supabase when signed in.

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { BaseDatabaseAdapter } from "./adapter";
import type {
  Document,
  GuestIdentity,
  Page,
  QuotaBalance,
  ScanConsumeResult,
} from "./types";

const supabaseUrl =
  (typeof process !== "undefined" &&
    (process.env as Record<string, string | undefined>).NEXT_PUBLIC_SUPABASE_URL) ||
  "";
const supabaseAnonKey =
  (typeof process !== "undefined" &&
    (process.env as Record<string, string | undefined>)
      .NEXT_PUBLIC_SUPABASE_ANON_KEY) ||
  "";

export class SupabaseDatabaseAdapter extends BaseDatabaseAdapter {
  private sb: SupabaseClient;

  constructor() {
    super();
    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        "Supabase provider selected but NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ANON_KEY are not set."
      );
    }
    this.sb = createClient(supabaseUrl, supabaseAnonKey);
  }

  // ----- Guest identity -----
  async getGuestByToken(token: string): Promise<GuestIdentity | null> {
    const { data, error } = await this.sb
      .from("guest_identities")
      .select("*")
      .eq("token_hash", token)
      .single();
    if (error || !data) return null;
    return this.mapGuest(data);
  }

  async createGuestIdentity(guest: {
    token_hash: string;
    fingerprint_hash?: string;
    ip_hash?: string;
    cluster_id?: string;
  }): Promise<GuestIdentity> {
    const { data, error } = await this.sb
      .from("guest_identities")
      .insert([
        {
          token_hash: guest.token_hash,
          fingerprint_hash: guest.fingerprint_hash ?? null,
          ip_hash: guest.ip_hash ?? null,
          cluster_id: guest.cluster_id ?? null,
        },
      ])
      .select()
      .single();
    if (error || !data) throw new Error(`createGuestIdentity failed: ${error?.message}`);
    return this.mapGuest(data);
  }

  async updateGuestLastSeen(guestId: string): Promise<void> {
    await this.sb
      .from("guest_identities")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", guestId);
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
    const { data, error } = await this.sb
      .rpc("guest_balance", { p_guest_id: id })
      .single();
    if (error || data == null) {
      // Fall back to summing the ledger if the RPC isn't deployed yet.
      const { data: rows, error: err2 } = await this.sb
        .from("quota_ledger")
        .select("delta")
        .eq("guest_id", id);
      if (err2) throw new Error(`getQuotaBalance failed: ${err2.message}`);
      const balance = (rows ?? []).reduce((sum, r) => sum + (r.delta ?? 0), 0);
      return this.chipForBalance(balance);
    }
    return this.chipForBalance(Number((data as { balance: number }).balance));
  }

  async consumeScan(
    ownerId: string | null,
    guestId: string | null,
    idempotencyKey: string
  ): Promise<ScanConsumeResult> {
    const { data, error } = await this.sb.rpc("consume_scan", {
      p_owner_id: ownerId,
      p_guest_id: guestId,
      p_idempotency_key: idempotencyKey,
    });
    if (error) {
      // If the Postgres function isn't deployed, degrade gracefully.
      return { consumed: false, balance_after: 0, reason: error.message };
    }
    return {
      consumed: data?.consumed ?? false,
      balance_after: Number(data?.balance_after ?? 0),
      reason: "scan_consume",
    };
  }

  async grantScans(
    ownerId: string | null,
    guestId: string | null,
    delta: number,
    reason: "guest_grant" | "monthly_grant" | "signup_bonus" | "referral_reward" | "plan_grant" | "scan_consume" | "scan_refund",
    idempotencyKey: string
  ): Promise<void> {
    const { error } = await this.sb.from("quota_ledger").insert([
      {
        owner_id: ownerId,
        guest_id: guestId,
        delta,
        reason,
        idempotency_key: idempotencyKey,
      },
    ]);
    if (error) throw new Error(`grantScans failed: ${error.message}`);
  }

  // ----- Documents -----
  async listDocuments(
    ownerId: string | null,
    guestId: string | null
  ): Promise<Document[]> {
    const { data, error } = await this.sb
      .from("documents")
      .select("*")
      .eq("owner_id", ownerId ?? "")
      .eq("guest_id", guestId ?? "")
      .is("deleted_at", null)
      .order("created_at", { ascending: false });
    if (error || !data) return [];
    return data.map((d) => this.mapDocument(d));
  }

  async getDocument(id: string): Promise<Document | null> {
    const { data, error } = await this.sb
      .from("documents")
      .select("*")
      .eq("id", id)
      .single();
    if (error || !data) return null;
    return this.mapDocument(data);
  }

  async createDocument(doc: Omit<Document, "id" | "created_at" | "updated_at">): Promise<Document> {
    const { data, error } = await this.sb
      .from("documents")
      .insert([this.unmapDocument(doc)])
      .select()
      .single();
    if (error || !data) throw new Error(`createDocument failed: ${error?.message}`);
    return this.mapDocument(data);
  }

  async updateDocument(
    id: string,
    patch: Partial<Pick<Document, "title" | "tags" | "is_favorite" | "content_type">>
  ): Promise<Document> {
    const { data, error } = await this.sb
      .from("documents")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error || !data) throw new Error(`updateDocument failed: ${error?.message}`);
    return this.mapDocument(data);
  }

  async deleteDocument(id: string): Promise<void> {
    const { error } = await this.sb
      .from("documents")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    if (error) throw new Error(`deleteDocument failed: ${error.message}`);
  }

  // ----- Pages -----
  async listPages(documentId: string): Promise<Page[]> {
    const { data, error } = await this.sb
      .from("pages")
      .select("*")
      .eq("document_id", documentId)
      .order("idx", { ascending: true });
    if (error || !data) return [];
    return data.map((p) => this.mapPage(p));
  }

  async getPage(id: string): Promise<Page | null> {
    const { data, error } = await this.sb.from("pages").select("*").eq("id", id).single();
    if (error || !data) return null;
    return this.mapPage(data);
  }

  async createPage(page: Omit<Page, "id" | "created_at" | "updated_at">): Promise<Page> {
    const { data, error } = await this.sb
      .from("pages")
      .insert([this.unmapPage(page)])
      .select()
      .single();
    if (error || !data) throw new Error(`createPage failed: ${error?.message}`);
    return this.mapPage(data);
  }

  async updatePageText(
    id: string,
    patch: Partial<Pick<Page, "ocr_text_cleaned" | "page_confidence" | "content_type">>
  ): Promise<Page> {
    const { data, error } = await this.sb
      .from("pages")
      .update({ ...patch, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select()
      .single();
    if (error) throw new Error(`updatePageText failed: ${error.message}`);
    if (!data) throw new Error(`updatePageText failed: no data returned`);
    return this.mapPage(data);
  }

  // ----- Health -----
  async healthcheck(): Promise<boolean> {
    const { error } = await this.sb.from("documents").select("id").limit(1);
    return !error;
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

  private unmapDocument(doc: Omit<Document, "id" | "created_at" | "updated_at">): any {
    return {
      owner_id: doc.owner_id,
      guest_id: doc.guest_id,
      title: doc.title,
      title_source: doc.title_source,
      page_count: doc.page_count,
      content_type: doc.content_type ?? null,
      tags: doc.tags,
      is_favorite: doc.is_favorite,
      deleted_at: doc.deleted_at,
      purge_after: doc.purge_after,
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
      words: row.words ?? [],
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

  private unmapPage(page: Omit<Page, "id" | "created_at" | "updated_at">): any {
    return {
      document_id: page.document_id,
      idx: page.idx,
      ocr_engine: page.ocr_engine,
      ocr_text_original: page.ocr_text_original,
      ocr_text_cleaned: page.ocr_text_cleaned,
      words: page.words,
      page_confidence: page.page_confidence,
      language: page.language,
      content_type: page.content_type ?? null,
      was_forced: page.was_forced,
      locked: page.locked,
      image_path: page.image_path,
      image_expires_at: page.image_expires_at,
      ledger_id: page.ledger_id,
    };
  }

  private chipForBalance(balance: number): QuotaBalance {
    let chip: QuotaBalance["chip"] = "ok";
    if (balance <= 1) chip = "red";
    else if (balance <= 2) chip = "amber";
    return { balance, tier: "guest", next_reset: null, chip };
  }
}
