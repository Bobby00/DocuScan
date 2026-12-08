// Abstract database adapter base class.
//
// Concrete providers (Supabase, PostgreSQL) extend this and implement the
// provider-specific calls. The rest of the app only ever uses the interface
// defined in types.ts (DatabaseAdapter), never a provider class directly.

import type { DatabaseAdapter } from "./types";

export abstract class BaseDatabaseAdapter implements DatabaseAdapter {
  abstract getGuestByToken(token: string): Promise<import("./types").GuestIdentity | null>;
  abstract createGuestIdentity(guest: {
    token_hash: string;
    fingerprint_hash?: string;
    ip_hash?: string;
    cluster_id?: string;
  }): Promise<import("./types").GuestIdentity>;
  abstract updateGuestLastSeen(guestId: string): Promise<void>;

  abstract getQuotaBalance(
    ownerId: string | null,
    guestId: string | null
  ): Promise<import("./types").QuotaBalance>;
  abstract consumeScan(
    ownerId: string | null,
    guestId: string | null,
    idempotencyKey: string
  ): Promise<import("./types").ScanConsumeResult>;
  abstract grantScans(
    ownerId: string | null,
    guestId: string | null,
    delta: number,
    reason: import("./types").QuotaLedgerEntry["reason"],
    idempotencyKey: string
  ): Promise<void>;

  abstract listDocuments(
    ownerId: string | null,
    guestId: string | null
  ): Promise<import("./types").Document[]>;
  abstract getDocument(id: string): Promise<import("./types").Document | null>;
  abstract createDocument(doc: Omit<
    import("./types").Document,
    "id" | "created_at" | "updated_at"
  >): Promise<import("./types").Document>;
  abstract updateDocument(
    id: string,
    patch: Partial<
      Pick<
        import("./types").Document,
        "title" | "tags" | "is_favorite" | "content_type" | "owner_id" | "guest_id"
      >
    >
  ): Promise<import("./types").Document>;
  abstract deleteDocument(id: string): Promise<void>;

  abstract listPages(documentId: string): Promise<import("./types").Page[]>;
  abstract getPage(id: string): Promise<import("./types").Page | null>;
  abstract createPage(page: Omit<
    import("./types").Page,
    "id" | "created_at" | "updated_at"
  >): Promise<import("./types").Page>;
  abstract updatePageText(
    id: string,
    patch: Partial<
      Pick<
        import("./types").Page,
        "ocr_text_cleaned" | "page_confidence" | "content_type"
      >
    >
  ): Promise<import("./types").Page>;

  abstract healthcheck(): Promise<boolean>;
}
