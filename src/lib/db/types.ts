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
  was_forced?: boolean;  // D5: forced scan flag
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

// Batch scan result types
export interface ScannedPageResult {
  id: string;
  fileName: string;
  imageUrl: string;
  title: string;
  recognizedText: string;
  cleanedText: string;
  confidence: number;
  pageCount: number;
  contentType: DocumentKind | "unknown";
  isProcessed: boolean;
  was_forced?: boolean;  // D5: forced scan flag
  processingError?: string;
}

export interface BatchScanResult {
  id: string;
  totalFiles: number;
  successful: number;
  failed: number;
  groups: ScanGroup[];
  results: ScannedPageResult[];
  createdAt: string;
}

export interface ScanGroup {
  id: string;
  name: string;
  description: string;
  documentIds: string[];
  icon: string;
  color: string;
}

// Content-type detection from OCR text
export function detectContentType(text: string): DocumentKind | "unknown" {
  const lower = text.toLowerCase();
  const total = lower.length;

  const receiptKeywords = ["total", "subtotal", "tax", "receipt", "checkout", "cashier", "change", "balance due", "thank you", "sold by"];
  const formKeywords = ["form", "application", "registration", "field", "checkbox", "signature", "date of birth", "ssn", "address"];
  const notesKeywords = ["meeting", "notes", "agenda", "action item", "todo", "brainstorm", "idea", "sketch"];
  const documentKeywords = ["agreement", "contract", "terms", "conditions", "party", "hereby", "whereas", "clause", "section"];

  let receiptScore = 0;
  let formScore = 0;
  let notesScore = 0;
  let documentScore = 0;

  receiptKeywords.forEach(k => { if (lower.includes(k)) receiptScore += 1; });
  formKeywords.forEach(k => { if (lower.includes(k)) formScore += 1; });
  notesKeywords.forEach(k => { if (lower.includes(k)) notesScore += 1; });
  documentKeywords.forEach(k => { if (lower.includes(k)) documentScore += 1; });

  const scores = { receipt: receiptScore, form: formScore, notes: notesScore, document: documentScore };
  const maxScore = Math.max(receiptScore, formScore, notesScore, documentScore);

  if (maxScore === 0) return "unknown";
  if (scores.receipt === maxScore) return "receipt";
  if (scores.form === maxScore) return "form";
  if (scores.notes === maxScore) return "notes";
  return "document";
}

// Smart grouping: group scanned results by content similarity
export function groupScanResults(results: ScannedPageResult[]): ScanGroup[] {
  const groups: ScanGroup[] = [];
  const used = new Set<string>();

  const groupConfigs = [
    { name: "Receipts", icon: "🧾", color: "collection-mint", keyword: ["total", "subtotal", "tax", "receipt", "checkout"], type: "receipt" },
    { name: "Notes", icon: "📝", color: "collection-coral", keyword: ["meeting", "agenda", "notes", "todo", "idea"], type: "notes" },
    { name: "Documents", icon: "📄", color: "collection-blue", keyword: ["agreement", "contract", "terms", "clause", "section"], type: "document" },
    { name: "Forms", icon: "📋", color: "collection-gold", keyword: ["application", "registration", "signature", "field"], type: "form" },
    { name: "Other", icon: "📎", color: "collection-gold", keyword: [], type: "unknown" },
  ];

  groupConfigs.forEach(config => {
    const members: string[] = [];
    results.forEach(r => {
      if (used.has(r.id)) return;
      const lower = r.recognizedText.toLowerCase();
      if (config.keyword.length === 0 || config.keyword.some(k => lower.includes(k))) {
        members.push(r.id);
        used.add(r.id);
      }
    });
    if (members.length > 0) {
      groups.push({
        id: `group-${config.name.toLowerCase()}`,
        name: config.name,
        description: `${members.length} page${members.length > 1 ? "s" : ""}`,
        documentIds: members,
        icon: config.icon,
        color: config.color,
      });
    }
  });

  // Add remaining ungrouped results to "Other"
  const ungrouped = results.filter(r => !used.has(r.id));
  if (ungrouped.length > 0) {
    groups.push({
      id: "group-other",
      name: "Other",
      description: `${ungrouped.length} page${ungrouped.length > 1 ? "s" : ""}`,
      documentIds: ungrouped.map(r => r.id),
      icon: "📎",
      color: "collection-gold",
    });
  }

  return groups;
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
    patch: Partial<Pick<Document, "title" | "tags" | "is_favorite" | "content_type" | "owner_id" | "guest_id">>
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
