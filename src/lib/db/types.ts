// Shared database types for Scribe.
//
// These are provider-agnostic so the UI and business logic never import a
// specific database client directly. Switch providers by changing
// DATABASE_PROVIDER in .env.local (supabase | postgres).

export type DocumentKind = "receipt" | "notes" | "document" | "form";

export interface Document {
  id: string;
  owner_id: string | null;
  guest_id: string | null;
  title: string;
  title_source: string; // "user" | "auto"
  page_count: number;
  content_type?: DocumentKind;
  tags: string[];
  is_favorite: boolean;
  cleanedText?: string;
  deleted_at: string | null;
  purge_after: string | null;
  created_at: string;
  updated_at: string;
}

export interface Page {
  id: string;
  document_id: string;
  idx: number; // page number within document (0-based)
  ocr_engine: string;
  ocr_text_original: string; // immutable
  ocr_text_cleaned: string | null;
  words: Array<{
    text: string;
    confidence: number;
    bbox: [number, number, number, number];
  }>;
  page_confidence: number; // 0..1
  language: string;
  content_type?: DocumentKind;
  was_forced: boolean;
  locked: boolean; // guest gate: true = no readable text
  image_path: string | null;
  image_expires_at: string | null;
  ledger_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface GuestIdentity {
  id: string;
  token_hash: string;
  fingerprint_hash: string | null;
  ip_hash: string | null;
  cluster_id: string | null;
  last_seen_at: string | null;
  created_at: string;
}

export interface QuotaBalance {
  balance: number;
  tier: "guest" | "free" | "premium";
  next_reset: string | null;
  chip: "ok" | "amber" | "red"; // ok / amber (2 left) / red (1 left)
}

export interface QuotaLedgerEntry {
  id: string;
  owner_id: string | null;
  guest_id: string | null;
  delta: number;
  reason:
    | "guest_grant"
    | "monthly_grant"
    | "signup_bonus"
    | "referral_reward"
    | "plan_grant"
    | "scan_consume"
    | "scan_refund";
  ref_id: string | null;
  idempotency_key: string;
  period: string | null;
  created_at: string;
}

export interface ScanConsumeResult {
  consumed: boolean;
  balance_after: number;
  reason: string;
}

// Adapter contract. Every provider implements this so the rest of the app
// stays database-agnostic.
export interface DatabaseAdapter {
  // Guest identity
  getGuestByToken(token: string): Promise<GuestIdentity | null>;
  createGuestIdentity(guest: {
    token_hash: string;
    fingerprint_hash?: string;
    ip_hash?: string;
    cluster_id?: string;
  }): Promise<GuestIdentity>;
  updateGuestLastSeen(guestId: string): Promise<void>;

  // Quota
  getQuotaBalance(ownerId: string | null, guestId: string | null): Promise<QuotaBalance>;
  consumeScan(
    ownerId: string | null,
    guestId: string | null,
    idempotencyKey: string
  ): Promise<ScanConsumeResult>;
  grantScans(
    ownerId: string | null,
    guestId: string | null,
    delta: number,
    reason: QuotaLedgerEntry["reason"],
    idempotencyKey: string
  ): Promise<void>;

  // Documents
  listDocuments(ownerId: string | null, guestId: string | null): Promise<Document[]>;
  getDocument(id: string): Promise<Document | null>;
  createDocument(doc: Omit<Document, "id" | "created_at" | "updated_at">): Promise<Document>;
  updateDocument(
    id: string,
    patch: Partial<Pick<Document, "title" | "tags" | "is_favorite" | "content_type">>
  ): Promise<Document>;
  deleteDocument(id: string): Promise<void>;

  // Pages
  listPages(documentId: string): Promise<Page[]>;
  getPage(id: string): Promise<Page | null>;
  createPage(page: Omit<Page, "id" | "created_at" | "updated_at">): Promise<Page>;
  updatePageText(
    id: string,
    patch: Partial<Pick<Page, "ocr_text_cleaned" | "page_confidence" | "content_type">>
  ): Promise<Page>;

  // Health
  healthcheck(): Promise<boolean>;
}
