"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Cloud,
  Copy,
  Download,
  FileImage,
  FileSpreadsheet,
  FileText,
  FolderHeart,
  Image as ImageIcon,
  Inbox,
  Languages,
  ListChecks,
  LockKeyhole,
  LogIn,
  LogOut,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Tag,
  Upload,
  UserPlus,
  WandSparkles,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { createClient } from "@/lib/supabase/browser";
import { useOcr } from "@/hooks/use-ocr";
import { PRODUCT_NAME } from "@/lib/product";
import { getDb } from "@/lib/db";
import {
  getCounterAmberAt,
  getCounterRedAt,
  getGuestScanLimit,
  getGuestMaxDocPages,
  getGuestHoldDays,
} from "@/lib/config";
import {
  detectContentType,
  groupScanResults,
  type BatchScanResult,
  type ScannedPageResult,
} from "@/lib/db/types";

type WorkspaceView =
  | "scan"
  | "library"
  | "inbox"
  | "search"
  | "favorites"
  | "collections"
  | "settings"
  | "review"
  | "batch";

type ContentType = "receipt" | "notes" | "document" | "form";

interface Document {
  id: string;
  title: string;
  detail: string;
  snippet: string;
  kind: ContentType;
  tag: string;
  imageUrl?: string; // object URL for a real scan
  isSample?: boolean;
  pages: number;
  recognizedText?: string;
  cleanedText?: string;
  confidence?: number;
  was_forced?: boolean;  // D5: forced scan flag
  createdAt: string;
}

const navigation: { id: WorkspaceView; label: string; icon: React.ElementType }[] = [
  { id: "library", label: "Library", icon: FileText },
  { id: "inbox", label: "Inbox", icon: Inbox },
  { id: "search", label: "Search", icon: Search },
  { id: "favorites", label: "Favorites", icon: Star },
  { id: "collections", label: "Collections", icon: FolderHeart },
];

const LIMIT = getGuestScanLimit();
const MAX_DOC_PAGES = getGuestMaxDocPages();
const HOLD_DAYS = getGuestHoldDays();

const AMBER_AT = getCounterAmberAt();
const RED_AT = getCounterRedAt();

function counterState(left: number) {
  if (left <= RED_AT) return "red";
  if (left <= AMBER_AT) return "amber";
  return "ok";
}

const initialDocuments: Document[] = [
  {
    id: "1",
    title: "Westside Market · Receipt",
    detail: "Receipt · 1 page · Aug 22",
    snippet: "Whole milk, sourdough, seasonal greens…",
    kind: "receipt",
    tag: "Receipt",
    pages: 1,
    createdAt: "Aug 22",
  },
  {
    id: "2",
    title: "Design review notes",
    detail: "Handwriting · 3 pages · Aug 21",
    snippet: "The new onboarding should feel calm and…",
    kind: "notes",
    tag: "Notes",
    pages: 3,
    createdAt: "Aug 21",
  },
  {
    id: "3",
    title: "Rental agreement",
    detail: "Document · 8 pages · Aug 19",
    snippet: "Lease term begins on the first day of…",
    kind: "document",
    tag: "Personal",
    pages: 8,
    createdAt: "Aug 19",
  },
  {
    id: "4",
    title: "Warranty registration",
    detail: "Form · 2 pages · Aug 17",
    snippet: "Model number: A-2048 · purchased…",
    kind: "form",
    tag: "Forms",
    pages: 2,
    createdAt: "Aug 17",
  },
];

const SAMPLE_TEXT = `WESTSIDE MARKET & GOODS

1428 Juniper Ave · Oakland, CA

08/22/26  10:42 AM   SALE 0448

Organic sourdough        8.50
Seasonal greens          6.00
Whole milk · 1 gal       5.25
Stone fruit, loose       4.80

TOTAL        $24.55

THANK YOU FOR SHOPPING LOCAL`;

function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <FileText />
    </span>
  );
}

function DocumentGlyph({ kind }: { kind: ContentType }) {
  if (kind === "receipt") return <FileSpreadsheet aria-hidden="true" />;
  if (kind === "notes") return <BookOpen aria-hidden="true" />;
  if (kind === "form") return <ListChecks aria-hidden="true" />;
  return <FileText aria-hidden="true" />;
}

function PageTitle({
  eyebrow,
  title,
  detail,
  action,
}: {
  eyebrow: string;
  title: string;
  detail?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="page-title-row">
      <div>
        <span className="eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        {detail && <p>{detail}</p>}
      </div>
      {action && <div className="page-title-action">{action}</div>}
    </div>
  );
}

function SampleReceipt() {
  return (
    <div className="receipt-paper" aria-label="Sample receipt preview">
      <div className="receipt-header">
        <span className="receipt-logo">W</span>
        <span>
          <strong>WESTSIDE</strong>
          <small>MARKET &amp; GOODS</small>
        </span>
      </div>
      <span className="receipt-location">1428 JUNIPER AVE · OAKLAND, CA</span>
      <div className="receipt-rule" />
      <div className="receipt-meta">
        <span>08/22/26  10:42 AM</span>
        <span>SALE 0448</span>
      </div>
      <div className="receipt-items">
        <span>Organic sourdough</span>
        <span>8.50</span>
        <span>Seasonal greens</span>
        <span>6.00</span>
        <span>Whole milk · 1 gal</span>
        <span>5.25</span>
        <span>Stone fruit, loose</span>
        <span>4.80</span>
      </div>
      <div className="receipt-rule" />
      <div className="receipt-total">
        <span>TOTAL</span>
        <strong>$24.55</strong>
      </div>
      <span className="receipt-thanks">THANK YOU FOR SHOPPING LOCAL</span>
      <span className="receipt-barcode" aria-hidden="true">
        <i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i /><i />
      </span>
    </div>
  );
}

export function ScribeWorkspace() {
  const [view, setView] = useState<WorkspaceView>("scan");
  const [sampleUsed, setSampleUsed] = useState(false);
  const [keepOnDevice, setKeepOnDevice] = useState(false);
  const [autoClean, setAutoClean] = useState(true);
  const [textVersion, setTextVersion] = useState<"Cleaned" | "Original">("Cleaned");
  const [guestScansUsed, setGuestScansUsed] = useState(sampleUsed ? 1 : 0);
  const [documents, setDocuments] = useState<Document[]>(initialDocuments);
  const [reviewDoc, setReviewDoc] = useState<Document | null>(null);
  const [batchDoc, setBatchDoc] = useState<BatchScanResult | null>(null);
  const [scanning, setScanning] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [supabase] = useState(() => createClient());
  const [user, setUser] = useState<{ email: string; id: string } | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<"signin" | "signup">("signin");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [currentOcrFile, setCurrentOcrFile] = useState<File | null>(null);
  const [cleanedTextMap, setCleanedTextMap] = useState<Map<string, string>>(new Map());
  const [uploadingFiles, setUploadingFiles] = useState<Set<string>>(new Set());
  const [uploadProgress, setUploadProgress] = useState(0);
  const [quota, setQuota] = useState<{ balance: number; tier: string; chip: string } | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [forcedScanDialog, setForcedScanDialog] = useState<{ file: File; confidence: number; resolve: ((value: "scan" | "retake" | "cancel") => void) | null } | null>(null);

  const fetchQuota = async () => {
    try {
      const res = await fetch("/api/v1/quota");
      if (res.ok) {
        const data = await res.json();
        setQuota(data);
      } else if (res.status === 401) {
        await fetch("/api/v1/guest/session", { method: "POST" });
        const res2 = await fetch("/api/v1/quota");
        if (res2.ok) {
          const data = await res2.json();
          setQuota(data);
        }
      }
    } catch (err) {
      console.error("Failed to fetch quota:", err);
    } finally {
      setQuotaLoading(false);
    }
  };

  useEffect(() => {
    fetchQuota();
  }, []);

  useEffect(() => {
    let db: any;
    const initDb = async () => {
      try {
        db = await getDb();
        const docs = await db.listDocuments(null, null);
        setDocuments(docs);
      } catch (err) {
        console.error("Failed to load documents from DB:", err);
        // Fall back to initialDocuments if DB fails
        setDocuments(initialDocuments);
      }
    };
    initDb();
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        setUser({ email: session.user.email ?? "", id: session.user.id });
      }
      setAuthLoading(false);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (event: any, session: any) => {
        if (session?.user) {
          setUser({ email: session.user.email ?? "", id: session.user.id });
        } else {
          setUser(null);
        }
        setAuthLoading(false);
      }
    );
    return () => {
      authListener.subscription.unsubscribe();
    };
  }, [supabase]);

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    const { error } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: authPassword,
    });
    if (error) setAuthError(error.message);
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    const { error, data } = await supabase.auth.signUp({
      email: authEmail,
      password: authPassword,
    });
    if (error) {
      setAuthError(error.message);
      return;
    }
    setAuthError("Check your email to confirm your account.");

    // Migrate guest scans to account
    try {
      await fetch("/api/v1/auth/link-guest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestId: user?.id }),
      });
      await fetchQuota();
      const dbDocs: import("@/lib/db/types").Document[] = await (
        await getDb()
      ).listDocuments(user?.id ?? "", null);
      const mappedDocs: Document[] = dbDocs.map((d) => ({
        id: d.id,
        title: d.title,
        detail: d.title_source || "",
        snippet: d.cleanedText?.slice(0, 120) || "",
        kind: (d.content_type as ContentType) ?? "document",
        tag: d.title_source ?? "Scan",
        pages: d.page_count,
        recognizedText: d.cleanedText ?? d.title ?? "",
        confidence: 0,
        createdAt: d.created_at,
        imageUrl: undefined,
      }));
      setDocuments(mappedDocs);
    } catch (err) {
      console.error("Guest migration failed:", err);
    }
  };

  const handleSignOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setProfileMenuOpen(false);
  };

  const consumeScan = async (idempotencyKey: string) => {
    try {
      const res = await fetch("/api/v1/scans/consume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idempotencyKey }),
      });
      if (res.ok) {
        const data = await res.json();
        setQuota((prev) => (prev ? { ...prev, balance: data.balance_after } : prev));
        return data;
      }
    } catch (err) {
      console.error("Failed to consume scan:", err);
    }
    return null;
  };

  const isSignedIn = !!user;
  const displayName = user?.email?.split("@")[0] || "Guest";

  const handleOpenDocFromCollection = (doc: Document) => {
    setReviewDoc(doc);
    setView("review");
  };

  const { recognize, isLoading: ocrLoading, error: ocrWorkerError } = useOcr();

  const scansLeft = quota?.balance ?? LIMIT;
  const counter = counterState(scansLeft);
  const atLimit = scansLeft <= 0;

  const openSample = async () => {
    if (scansLeft <= 0) return;
    setSampleUsed(true);
    const consumeResult = await consumeScan("sample-scan");
    if (!consumeResult || !consumeResult.consumed) {
      setOcrError("Unable to consume scan. Quota may be exhausted.");
      return;
    }
    const sample: Document = {
      ...initialDocuments[0],
      id: "sample",
      isSample: true,
      recognizedText: SAMPLE_TEXT,
      cleanedText: SAMPLE_TEXT.replace(/\s+/g, " ").trim(),
      confidence: 96,
    };
    setCleanedTextMap((prev) => new Map(prev).set("sample", SAMPLE_TEXT.replace(/\s+/g, " ").trim()));
    setReviewDoc(sample);
    setView("review");
  };

  const handleFileSelect = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const newFiles = Array.from(files).filter((f) => f.type.startsWith("image/"));
    if (newFiles.length === 0) return;

    setOcrError(null);

    setUploadingFiles(new Set(newFiles.map(f => f.name)));
    let loaded = 0;
    const total = newFiles.reduce((sum, f) => sum + f.size, 0);

    for (let i = 0; i < newFiles.length; i++) {
      await new Promise(resolve => setTimeout(resolve, 50));
      loaded += newFiles[i].size;
      setUploadProgress(Math.round((loaded / total) * 100));
    }

    setPendingFiles((prev) => [...prev, ...newFiles]);
    setUploadingFiles(new Set());
    setUploadProgress(0);
    setOcrError(null);
  };

  const removePendingFile = (index: number) => {
    setPendingFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const startOcrBatch = async () => {
    if (pendingFiles.length === 0 || atLimit) return;
    setScanning(true);
    setOcrError(null);

    const db = await getDb();

    const results: ScannedPageResult[] = [];
    const batchId = `batch-${Date.now()}`;

    try {
      const sessionRes = await fetch("/api/v1/guest/session", { method: "POST" });
      if (!sessionRes.ok) {
        setOcrError("Failed to initialize guest session.");
        setScanning(false);
        return;
      }
    } catch (err) {
      setOcrError("Failed to connect to server. Please check your connection.");
      setScanning(false);
      return;
    }

    for (let i = 0; i < pendingFiles.length; i++) {
      if (scansLeft <= 0) {
        setOcrError("Scan limit reached. Stopping batch.");
        break;
      }
      const file = pendingFiles[i];
      setCurrentOcrFile(file);
      setOcrProgress(Math.round((i / pendingFiles.length) * 100));

      try {
        // Step 1: Run OCR first (before consuming scan quota)
        const recognizeWithTimeout = async (file: File, timeoutMs: number = 30000) => {
          const timeout = new Promise<never>((_, reject) =>
            setTimeout(() => reject(new Error("OCR timed out")), timeoutMs)
          );
          return Promise.race([recognize(file, "eng"), timeout]);
        };

        const result = await recognizeWithTimeout(file);
        const confidence = result.confidence || 0;

        // Step 2: Check confidence - forced scan gate (D5)
        let isForced = false;
        if (confidence < 60) {
          const userDecision = await new Promise<"scan" | "retake" | "cancel">((resolve) => {
            setForcedScanDialog({
              file,
              confidence,
              resolve,
            });
          });

          if (userDecision === "retake") {
            // Skip this file, don't consume - user wants to retake
            continue;
          }
          if (userDecision === "cancel") {
            setOcrError("Batch cancelled by user.");
            break;
          }
          isForced = true; // User chose "Scan anyway"
        }

        // Step 3: Consume scan only after OCR confirms page is readable or user forces it
        const consumeResult = await consumeScan(`scan:${Date.now()}-${i}`);
        if (!consumeResult || !consumeResult.consumed) {
          setOcrError("Unable to consume scan. Quota may be exhausted.");
          break;
        }

        // Step 4: Process result
        const imageUrl = URL.createObjectURL(file);
        const title =
          file.name.replace(/\.[^/.]+$/, "") || "Untitled scan";
        const cleaned = autoClean ? await runCleanup(result.text) : result.text;
        const contentType = detectContentType(result.text);
        const docId = `scan-${Date.now()}-${i}`;

        const pageResult: ScannedPageResult = {
          id: docId,
          fileName: file.name,
          imageUrl,
          title,
          recognizedText: result.text,
          cleanedText: cleaned,
          confidence: result.confidence,
          pageCount: 1,
          contentType,
          isProcessed: true,
          was_forced: isForced,
        };
        results.push(pageResult);

        const doc: Document = {
          id: docId,
          title,
          detail: `${result.confidence.toFixed(0)}% confidence · 1 page${isForced ? " · Forced scan" : ""}`,
          snippet: result.text.slice(0, 120).replace(/\n+/g, " ") + (result.text.length > 120 ? "…" : ""),
          kind: (contentType as unknown as string) === "unknown" ? "document" : (contentType as ContentType),
          tag: contentType,
          imageUrl,
          pages: 1,
          recognizedText: result.text,
          cleanedText: cleaned,
          confidence: result.confidence,
          was_forced: isForced,
          createdAt: new Date().toLocaleDateString(undefined, {
            month: "short",
            day: "numeric",
          }),
        };
        setDocuments((prev) => [doc, ...prev]);
        setCleanedTextMap((prev) => new Map(prev).set(docId, cleaned));

        // Save document to Supabase
        try {
          const savedDoc = await db.createDocument({
            owner_id: null,
            guest_id: null,
            title: doc.title,
            title_source: "auto",
            page_count: doc.pages,
            content_type: doc.kind,
            tags: [],
            is_favorite: false,
            deleted_at: null,
            purge_after: null,
          });

          await db.createPage({
            document_id: savedDoc.id,
            idx: 0,
            ocr_engine: "tesseract.js",
            ocr_text_original: doc.recognizedText ?? "",
            ocr_text_cleaned: doc.cleanedText ?? null,
            words: [], // words not captured yet
            page_confidence: doc.confidence || 0,
            language: "eng",
            content_type: doc.kind,
            was_forced: doc.was_forced || false,
            locked: false,
            image_path: doc.imageUrl ?? null,
            image_expires_at: null,
            ledger_id: null,
          });

          // Update local doc ID to match DB-generated ID
          doc.id = savedDoc.id;
        } catch (dbErr) {
          console.error("Failed to save document to DB:", dbErr);
          // Continue anyway - document is saved locally
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Scan failed";
        setOcrError(prev => (prev ? `${prev}; ${msg} (${file.name})` : `Scan failed: ${file.name}`));
      }
    }

    setOcrProgress(100);
    setCurrentOcrFile(null);
    setPendingFiles([]);
    setScanning(false);
  };

  const runCleanup = async (text: string): Promise<string> => {
    let cleaned = text;

    // 1. Fix common OCR character substitutions (conservative - only where context is clear)
    cleaned = cleaned
      // Fix common OCR number-letter confusions in specific contexts
      .replace(/\b0(?=[a-z])/gi, "o")       // leading 0 before letter → o (e.g., "0ctober" → "october")
      .replace(/\b1(?=[a-z])/gi, "l")       // leading 1 before letter → l
      .replace(/([a-z])0\b/gi, "$1o")       // trailing 0 after letter → o
      .replace(/([a-z])1\b/gi, "$1l")       // trailing 1 after letter → l

    // 2. Fix common OCR word errors
    const wordFixes: Record<string, string> = {
      "teh": "the",
      "recieve": "receive",
      "occur": "occur",
      "occured": "occurred",
      "occuring": "occurring",
      "reciept": "receipt",
      "receiept": "receipt",
      "seperate": "separate",
      "seperately": "separately",
      "occassion": "occasion",
      "occassional": "occasional",
      "definately": "definitely",
      "definate": "definite",
      "goverment": "government",
      "govermental": "governmental",
      "seperation": "separation",
      "accomodate": "accommodate",
      "accomodation": "accommodation",
      "embarass": "embarrass",
      "embarassing": "embarrassing",
      "reccommend": "recommend",
      "happend": "happened",
    };
    cleaned = cleaned.replace(/\b([a-zA-Z]+)\b/g, (match) => {
      const lower = match.toLowerCase();
      if (wordFixes[lower]) {
        // Preserve original casing
        if (match === match.toUpperCase()) return wordFixes[lower].toUpperCase();
        if (match[0] === match[0].toUpperCase()) return wordFixes[lower][0].toUpperCase() + wordFixes[lower].slice(1);
        return wordFixes[lower];
      }
      return match;
    });

    // 3. Fix spacing around numbers, currency, and punctuation
    cleaned = cleaned
      // Space between number and currency symbol: "$5" → "$ 5" is wrong, but "5 $" → "5$" 
      .replace(/(\d)\s*([$€£¥])\s*(\d)/g, "$1$2$3")   // "5 $ 10" → "5$10"
      .replace(/([$€£¥])\s*(\d)/g, "$1$2")             // "$ 5" → "$5"
      .replace(/(\d)\s*([$€£¥])/g, "$1$2")             // "5 $" → "5$"
      // Space after periods, commas, colons, semicolons
      .replace(/([.!?;:,])([^\s\d])/g, "$1 $2")        // "word.word" → "word. word"
      // Space before opening parens, after closing parens
      .replace(/(\w)\s*(\()/, "$1 ($2")                // "word(" → "word ("
      .replace(/(\))\s*(\w)/g, "$1 $2")                // ")word" → ") word"
      // Fix multiple spaces
      .replace(/\s+/g, " ")
      .trim();

    // 4. Fix common line-break issues (words split across lines)
    cleaned = cleaned.replace(/([a-z])-\s*\n\s*([a-z])/g, "$1$2");  // "word-\nword" → "wordword"

    // 5. Remove repeated characters (OCR artifacts like "heeeello")
    cleaned = cleaned.replace(/([a-zA-Z])\1{3,}/g, "$1$1");  // "heeeello" → "hello"

    // 6. Fix common spacing issues around punctuation
    cleaned = cleaned
      .replace(/\s+([.!?;:])/g, "$1")        // "word ." → "word."
      .replace(/([.!?;:])\s{2,}/g, "$1 ")    // "word.  next" → "word. next"

    return cleaned.trim();
  };

  const viewLabel = (v: WorkspaceView) => {
    const labels: Record<WorkspaceView, string> = {
      scan: "New scan",
      library: "Library",
      inbox: "Inbox",
      search: "Search",
      favorites: "Favorites",
      collections: "Collections",
      settings: "Settings",
      review: "Review document",
      batch: "Batch Results",
    };
    return labels[v];
  };

  return (
    <div className="workspace-frame">
      <aside className="workspace-sidebar">
        <div className="brand-lockup">
          <BrandMark />
          <span className="brand-name">{PRODUCT_NAME}</span>
          <span className="brand-edition">WEB</span>
        </div>

        <div className="space-switcher">
          <span className="space-avatar">G</span>
          <span className="space-copy">
            <strong>Guest space</strong>
            <small>Personal library</small>
          </span>
          <ChevronDown className="space-chevron" aria-hidden="true" />
        </div>

        <Button
          className="new-scan-button"
          onClick={() => setView("scan")}
          disabled={atLimit}
        >
          <Plus aria-hidden="true" />
          New scan
          <span className="scan-shortcut">⌘ J</span>
        </Button>

        <nav className="sidebar-navigation" aria-label="Main navigation">
          <span className="nav-caption">WORKSPACE</span>
          {navigation.map(({ id, label, icon: Icon }) => (
            <Button
              key={id}
              variant="ghost"
              className={`sidebar-link${view === id ? " is-active" : ""}`}
              aria-current={view === id ? "page" : undefined}
              onClick={() => setView(id)}
            >
              <Icon aria-hidden="true" />
              <span>{label}</span>
              {id === "inbox" && <span className="nav-count">{getInboxCount(documents)}</span>}
            </Button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="privacy-note">
            <ShieldCheck aria-hidden="true" />
            <span>Private by default</span>
          </div>
          <Button
            variant="ghost"
            className={`sidebar-link${view === "settings" ? " is-active" : ""}`}
            onClick={() => setView("settings")}
            aria-current={view === "settings" ? "page" : undefined}
          >
            <Settings aria-hidden="true" />
            <span>Settings</span>
          </Button>
          <Button variant="ghost" className="sidebar-link" title="Help and support">
            <CircleHelp aria-hidden="true" />
            <span>Help & support</span>
          </Button>
          <div className="guest-card">
            <div className="guest-card-top">
              <span>GUEST SCANS</span>
              <strong>{scansLeft}<small> / {LIMIT} left</small></strong>
            </div>
            <div className="quota-track">
              <span className={guestScansUsed > 0 ? "quota-used-one" : ""} />
            </div>
            <span className="guest-card-foot" onClick={() => { setAuthMode("signup"); setAuthModalOpen(true); }} style={{ cursor: "pointer" }}>
              {atLimit ? "Limit reached — sign up for more" : "Sign up for more scans"}
            </span>
          </div>
          <div
            className="profile-row"
            onClick={() => setProfileMenuOpen(!profileMenuOpen)}
            style={{ cursor: "pointer" }}
          >
            <span className="profile-avatar">
              {isSignedIn ? user?.email?.charAt(0).toUpperCase() : "G"}
            </span>
            <span className="profile-copy">
              <strong>{isSignedIn ? user?.email : "Guest"}</strong>
              <small>{isSignedIn ? "Signed in" : "Free plan"}</small>
            </span>
            <MoreHorizontal aria-hidden="true" />
          </div>
          {profileMenuOpen && (
            <div className="profile-dropdown">
              {isSignedIn ? (
                <>
                  <div className="dropdown-item" onClick={() => setView("settings")}>
                    <Settings aria-hidden="true" /> Settings
                  </div>
                  <div className="dropdown-item" onClick={handleSignOut}>
                    <LogOut aria-hidden="true" /> Sign out
                  </div>
                </>
              ) : (
                <>
                  <div className="dropdown-item" onClick={() => { setProfileMenuOpen(false); setAuthMode("signin"); setAuthModalOpen(true); }}>
                    <LogIn aria-hidden="true" /> Sign in
                  </div>
                  <div className="dropdown-item" onClick={() => { setProfileMenuOpen(false); setAuthMode("signup"); setAuthModalOpen(true); }}>
                    <UserPlus aria-hidden="true" /> Sign up
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </aside>

      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="mobile-brand-lockup">
            <BrandMark />
            <span>{PRODUCT_NAME}</span>
          </div>
          <div className="topbar-breadcrumb">
            <span>
              {view === "scan"
                ? "Get started"
                : view === "review"
                  ? "All scans"
                  : view === "batch"
                    ? "All scans"
                    : "Workspace"}
            </span>
            <ChevronRight aria-hidden="true" />
            <strong>{viewLabel(view)}</strong>
          </div>
          <div className="topbar-actions">
            <span className="quota-chip">
              <span className="quota-dot" />
              {scansLeft} scans left
              <span
                className="quota-chip-prompt"
                onClick={() => { setAuthMode("signup"); setAuthModalOpen(true); }}
                style={{ cursor: "pointer" }}
                >· Sign up for more</span
              >
            </span>
            {isSignedIn ? (
              <Button variant="outline" className="sign-in-button" onClick={() => { setProfileMenuOpen(false); setAuthModalOpen(false); }}>
                Sign out
              </Button>
            ) : (
              <Button variant="outline" className="sign-in-button" onClick={() => { setAuthMode("signin"); setAuthModalOpen(true); }}>
                Sign in
              </Button>
            )}
          </div>
        </header>

        <main className="workspace-content">
          {ocrWorkerError && (
            <div className="mb-4 p-3 rounded-md border border-destructive/30 bg-destructive/5 text-destructive text-sm">
              OCR engine: {ocrWorkerError}
            </div>
          )}
          {view === "scan" && (
            <ScanScreen
              documents={documents}
              onFileSelect={handleFileSelect}
              onTrySample={openSample}
              onOpenLibrary={() => setView("library")}
              onOpenDocument={(doc) => {
                setReviewDoc(doc);
                setView("review");
              }}
              scanning={scanning}
              ocrError={ocrError}
              scansLeft={scansLeft}
              limit={LIMIT}
              onDismissOcr={() => setOcrError(null)}
              pendingFiles={pendingFiles}
              removePendingFile={removePendingFile}
              startOcrBatch={startOcrBatch}
              ocrProgress={ocrProgress}
              currentOcrFile={currentOcrFile}
              uploadingFiles={uploadingFiles}
              uploadProgress={uploadProgress}
            />
          )}
          {view === "library" && (
            <LibraryScreen
              documents={documents}
              onOpenDocument={(doc) => {
                setReviewDoc(doc);
                setView("review");
              }}
              onNewScan={() => setView("scan")}
            />
          )}
          {view === "inbox" && <InboxScreen documents={documents} onOpenDocument={(doc) => { setReviewDoc(doc); setView("review"); }} />}
          {view === "search" && <SearchScreen onOpenDocument={() => setView("review")} documents={documents} />}
          {view === "favorites" && (
            <LibraryScreen
              documents={documents.filter((d) => d.tag === "Personal")}
              onOpenDocument={(doc) => {
                setReviewDoc(doc);
                setView("review");
              }}
              onNewScan={() => setView("scan")}
              favoritesOnly
            />
          )}
          {view === "collections" && (
            <CollectionsScreen documents={documents} onOpenDocument={handleOpenDocFromCollection} />
          )}
          {view === "settings" && (
            <SettingsScreen
              keepOnDevice={keepOnDevice}
              setKeepOnDevice={setKeepOnDevice}
              autoClean={autoClean}
              setAutoClean={setAutoClean}
            />
          )}
          {view === "review" && reviewDoc && (
            <ReviewScreen
              doc={reviewDoc}
              textVersion={textVersion}
              setTextVersion={setTextVersion}
              onBack={() => {
                setView("library");
                setReviewDoc(null);
              }}
              setDocuments={setDocuments}
              setReviewDoc={setReviewDoc}
            />
          )}
          {view === "batch" && batchDoc && (
            <BatchReviewScreen
              batch={batchDoc}
              onBack={() => setView("library")}
              onOpenDocument={(doc) => {
                setReviewDoc(doc);
                setView("review");
              }}
              setDocuments={setDocuments}
              setReviewDoc={setReviewDoc}
              setView={setView}
            />
          )}
          {forcedScanDialog && (
            <ScanQualityDialog
              file={forcedScanDialog.file}
              confidence={forcedScanDialog.confidence}
              scansLeft={scansLeft}
              onResolve={(decision) => {
                forcedScanDialog.resolve?.(decision);
                setForcedScanDialog(null);
              }}
            />
          )}
        </main>
      </div>

      <nav className="mobile-navigation" aria-label="Mobile navigation">
        <Button
          variant="ghost"
          className={view === "scan" ? "mobile-nav-link is-active" : "mobile-nav-link"}
          onClick={() => setView("scan")}
          aria-label="New scan"
          aria-current={view === "scan" ? "page" : undefined}
          disabled={atLimit}
        >
          <Plus /><span>Scan</span>
        </Button>
        <Button
          variant="ghost"
          className={
            view === "library" || view === "review" || view === "batch" ? "mobile-nav-link is-active" : "mobile-nav-link"
          }
          onClick={() => setView("library")}
          aria-label="Library"
          aria-current={view === "library" ? "page" : undefined}
        >
          <FileText /><span>Library</span>
        </Button>
        <Button
          variant="ghost"
          className={view === "search" ? "mobile-nav-link is-active" : "mobile-nav-link"}
          onClick={() => setView("search")}
          aria-label="Search"
          aria-current={view === "search" ? "page" : undefined}
        >
          <Search /><span>Search</span>
        </Button>
        <Button
          variant="ghost"
          className={view === "settings" ? "mobile-nav-link is-active" : "mobile-nav-link"}
          onClick={() => setView("settings")}
          aria-label="Settings"
          aria-current={view === "settings" ? "page" : undefined}
        >
          <Settings /><span>Settings</span>
        </Button>
      </nav>

      {!authLoading && authModalOpen && !isSignedIn && (
        <div className="auth-modal-overlay" onClick={() => setAuthModalOpen(false)}>
          <div className="auth-modal" onClick={(e) => e.stopPropagation()}>
            <h2>{authMode === "signin" ? "Sign in" : "Create account"}</h2>
            {authError && <p className="auth-error">{authError}</p>}
            <form onSubmit={authMode === "signin" ? handleSignIn : handleSignUp}>
              <label>
                Email address
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  required
                  minLength={6}
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="••••••••"
                />
              </label>
              <Button type="submit" className="w-full" disabled={!authEmail || !authPassword}>
                {authMode === "signin" ? "Sign in" : "Create account"}
              </Button>
              <div className="auth-footer">
                {authMode === "signin" ? "Don't have an account? " : "Already have an account? "}
                <a onClick={(e) => { e.preventDefault(); setAuthMode(authMode === "signin" ? "signup" : "signin"); }}>
                  {authMode === "signin" ? "Sign up" : "Sign in"}
                </a>
              </div>
            </form>
          </div>
        </div>
      )}

      {!authLoading && isSignedIn && profileMenuOpen && (
        <div className="auth-modal-overlay" onClick={() => setProfileMenuOpen(false)}>
          <div className="auth-modal" onClick={(e) => e.stopPropagation()}>
            <h2>Account</h2>
            <p>Signed in as {user?.email}</p>
            <div className="auth-footer">
              <Button variant="outline" onClick={() => setProfileMenuOpen(false)}>Close</Button>
              <Button onClick={handleSignOut}>Sign out</Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- Scan Quality Dialog (forced scan gate D5) ---------- */
function ScanQualityDialog({
  file,
  confidence,
  scansLeft,
  onResolve,
}: {
  file: File;
  confidence: number;
  scansLeft: number;
  onResolve: (decision: "scan" | "retake" | "cancel") => void;
}) {
  return (
    <div className="review-screen screen-enter">
      <div className="review-screen screen-enter" style={{ zIndex: 1000 }}>
        <div className="review-heading-row">
          <div>
            <span className="eyebrow">SCAN QUALITY WARNING</span>
            <h1>Low Quality Scan</h1>
          </div>
          <div className="review-heading-actions">
            <Button variant="ghost" onClick={() => onResolve("cancel")}>
              Cancel
            </Button>
          </div>
        </div>

        <div className="review-columns" style={{ padding: "24px 40px" }}>
          <section className="review-image-pane">
            <div className="pane-heading">
              <span>FILE TO SCAN</span>
              <span className="scan-quality">
                <span className="quality-dot" style={{ background: "var(--destructive)" }} />
                Low confidence
              </span>
            </div>
            <div className="scan-image-stage">
              {file instanceof File && file.type.startsWith("image/") ? (
                <img
                  src={URL.createObjectURL(file)}
                  alt="Document to scan"
                  className="max-w-full max-h-full rounded-sm object-contain"
                />
              ) : (
                <div style={{ width: "100%", height: 200, background: "var(--surface-soft)", display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 7, color: "var(--muted-foreground)" }}>
                  Cannot preview file
                </div>
              )}
            </div>
          </section>

          <section className="review-text-pane">
            <div className="text-pane-heading">
              <span>CONFIDENCE SCORE</span>
              <span style={{ color: "var(--destructive)", fontWeight: 700 }}>
                {Math.round(confidence)}%
              </span>
            </div>
            <div className="recognized-copy">
              <p>The OCR engine could only confidently read {Math.round(confidence)}% of this page.</p>
              <p>This may result in poor text recognition. You can:</p>
              <ul style={{ marginLeft: 20, marginTop: 10, color: "var(--muted-foreground)" }}>
                <li><strong>Retake:</strong> Skip this page and rescan it with better lighting or focus.</li>
                <li><strong>Scan anyway:</strong> Consume 1 scan and proceed with low-confidence text.</li>
              </ul>
            </div>

            <div style={{ marginTop: 24, display: "flex", gap: 12, justifyContent: "flex-end" }}>
              <Button variant="ghost" onClick={() => onResolve("retake")}>
                Retake Scan
              </Button>
              <Button variant="outline" onClick={() => onResolve("scan")}>
                Scan Anyway ({scansLeft} left)
              </Button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* ---------- Scan screen ---------- */
function ScanScreen({
  documents,
  onFileSelect,
  onTrySample,
  onOpenLibrary,
  onOpenDocument,
  scanning,
  ocrError,
  scansLeft,
  limit,
  onDismissOcr,
  pendingFiles,
  removePendingFile,
  startOcrBatch,
  ocrProgress,
  currentOcrFile,
  uploadingFiles,
  uploadProgress,
}: {
  documents: Document[];
  onFileSelect: (files: FileList | null) => Promise<void>;
  onTrySample: () => void;
  onOpenLibrary: () => void;
  onOpenDocument: (doc: Document) => void;
  scanning: boolean;
  ocrError: string | null;
  scansLeft: number;
  limit: number;
  onDismissOcr: () => void;
  pendingFiles: File[];
  removePendingFile: (index: number) => void;
  startOcrBatch: () => void;
  ocrProgress: number;
  currentOcrFile: File | null;
  uploadingFiles: Set<string>;
  uploadProgress: number;
}) {
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "j" && scansLeft > 0) {
        e.preventDefault();
        fileInputRef.current?.click();
      }
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [scansLeft]);

  const triggerFile = () => fileInputRef.current?.click();

  const formatFileSize = (bytes: number) => {
    if (bytes === 0) return "0 Bytes";
    const k = 1024;
    const sizes = ["Bytes", "KB", "MB", "GB"];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + " " + sizes[i];
  };

  return (
    <div className="scan-screen screen-enter">
      <section className="scan-welcome">
        <div className="scan-welcome-copy">
          <span className="eyebrow">
            <span className="eyebrow-rule" />
            A CLEARER WAY TO KEEP PAPER
          </span>
          <h1>
            Make any page<br />
            <em>easy to find.</em>
          </h1>
          <p>
            Drop images here, or choose them from your device. Add multiple
            files, then start OCR when ready. Runs on-device — nothing leaves
            your browser.
          </p>
        </div>
        <div className="scan-welcome-note">
          <span className="note-number">01</span>
          <span>
            Private by default.<br />
            Your pages stay yours.
          </span>
        </div>
      </section>

      <section className="scan-workbench" aria-label="Try a document scan">
        <div className="upload-panel">
          <div className="upload-topline">
            <span className="upload-icon">
              <Upload aria-hidden="true" />
            </span>
            <span className="upload-limit">JPG · PNG · 1 page</span>
          </div>
          <h2>Bring a page in.</h2>
          <p>
            Drop images here, or choose them from your device. Add multiple
            files, then start OCR when ready. Runs on-device — nothing leaves
            your browser.
          </p>
          <div
            className="upload-dropzone"
            onDragOver={(e) => e.preventDefault()}
            onDragLeave={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              onFileSelect(e.dataTransfer.files);
            }}
          >
            <div className="dropzone-mark">
              <FileImage aria-hidden="true" />
            </div>
            <strong>Drop a file to scan</strong>
            <span>One page at a time</span>
            <input
              ref={fileInputRef}
              id="choose-file-input"
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => onFileSelect(e.target.files)}
            />
            <Button
              variant="outline"
              className="choose-file-button"
              onClick={triggerFile}
              disabled={scanning}
            >
              Choose a file
            </Button>
          </div>

          {uploadingFiles.size > 0 && (
            <div className="upload-progress">
              <div className="upload-progress-header">
                <span>Uploading {uploadingFiles.size} file{uploadingFiles.size > 1 ? "s" : ""}</span>
                <span>{uploadProgress}%</span>
              </div>
              <div className="upload-progress-bar">
                <div
                  className="upload-progress-fill"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            </div>
          )}

          {pendingFiles.length > 0 && (
            <div className="pending-files">
              <div className="pending-header">
                <strong>Pending scans ({pendingFiles.length})</strong>
                <span className="pending-total-size">
                  {formatFileSize(pendingFiles.reduce((sum, f) => sum + f.size, 0))}
                </span>
              </div>
              <div className="pending-list">
                {pendingFiles.map((file, index) => (
                  <div
                    key={file.name + index}
                    className="pending-item"
                  >
                    <div className="pending-info">
                      <span className="pending-name">{file.name}</span>
                      <span className="pending-size">{formatFileSize(file.size)}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removePendingFile(index)}
                      className="pending-remove"
                      aria-label="Remove"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
              <Button
                className="start-ocr-button"
                onClick={startOcrBatch}
                disabled={scanning || scansLeft <= 0}
              >
                {scanning ? (
                  <>
                    <RefreshCw className="spin" aria-hidden="true" />
                    Processing {ocrProgress}%
                  </>
                ) : (
                  <>
                    <RefreshCw aria-hidden="true" />
                    Start OCR ({pendingFiles.length})
                  </>
                )}
              </Button>
            </div>
          )}
          <div className="upload-divider"><span>or</span></div>
          <Button className="sample-button" onClick={onTrySample} disabled={scanning || scansLeft <= 0}>
            <Sparkles aria-hidden="true" />
            Try a sample scan
            <ArrowRight aria-hidden="true" />
          </Button>
          <div className="upload-footnote">
            <ShieldCheck aria-hidden="true" />
            <span>{scansLeft} free scans · No account needed</span>
          </div>
        </div>

        <div className="scan-sample-stage">
          <div className="sample-stage-header">
            <span>THE RESULT</span>
            <span className="live-dot" />
            <span>READY TO READ</span>
          </div>
          <div className="sample-sheet-wrap">
            <SampleReceipt />
            <div className="sample-result-callout">
              <span className="result-check"><Check aria-hidden="true" /></span>
              <span>
                <strong>Clean text, ready to search.</strong>
                <small>Original image is never saved on Free.</small>
              </span>
            </div>
          </div>
          <div className="sample-stage-footer">
            <span>WESTSIDE MARKET · 1 PAGE</span>
            <span>ON-DEVICE OCR</span>
          </div>
        </div>
      </section>

      {ocrError && (
        <div className="mt-3 p-3 rounded-md border border-destructive/30 bg-destructive/5 text-destructive text-sm">
          {ocrError}
          <button
            onClick={onDismissOcr}
            className="ml-2 text-xs underline text-primary"
            aria-label="Dismiss error"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="scan-value-strip">
        <div>
          <Search aria-hidden="true" /><span>Find a word, not a folder</span>
        </div>
        <span className="value-divider" />
        <div>
          <Pencil aria-hidden="true" /><span>Edit without starting over</span>
        </div>
        <span className="value-divider" />
        <div>
          <Download aria-hidden="true" /><span>Export when you need it</span>
        </div>
      </div>

      <section className="recent-section">
        <div className="section-heading-row">
          <div>
            <span className="eyebrow">YOUR WORKSPACE</span>
            <h2>Recent scans</h2>
          </div>
          <Button variant="ghost" className="text-action" onClick={onOpenLibrary}>
            View library
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>
        <DocumentList
          documents={documents.slice(0, 3)}
          onOpenDocument={onOpenDocument}
          compact
        />
      </section>
    </div>
  );
}

/* ---------- Batch Review screen ---------- */
function BatchReviewScreen({
  batch,
  onBack,
  onOpenDocument,
  setDocuments,
  setReviewDoc,
  setView,
}: {
  batch: BatchScanResult;
  onBack: () => void;
  onOpenDocument: (doc: Document) => void;
  setDocuments: React.Dispatch<React.SetStateAction<Document[]>>;
  setReviewDoc: React.Dispatch<React.SetStateAction<Document | null>>;
  setView: (view: WorkspaceView) => void;
}) {
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  const toggleGroup = (groupId: string) => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });
  };

  const isGroupExpanded = (groupId: string) => expandedGroups.has(groupId);

  return (
    <div className="review-screen screen-enter">
      <div className="review-heading-row">
        <div>
          <Button variant="ghost" className="back-link" onClick={onBack}>
            <ArrowLeft aria-hidden="true" /> All scans
          </Button>
          <span className="eyebrow">
            {batch.totalFiles} page{batch.totalFiles > 1 ? "s" : ""} · {new Date(batch.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
          </span>
          <h1>Batch Scan Results</h1>
        </div>
        <div className="review-heading-actions">
          <Button variant="outline">
            <Share2 aria-hidden="true" />Share all
          </Button>
          <Button>
            <Download aria-hidden="true" />Export all
          </Button>
        </div>
      </div>

      <div className="batch-summary">
        <div className="batch-stat">
          <span className="batch-stat-value">{batch.successful}</span>
          <span className="batch-stat-label">Successful</span>
        </div>
        <div className="batch-stat">
          <span className="batch-stat-value">{batch.failed}</span>
          <span className="batch-stat-label">Failed</span>
        </div>
        <div className="batch-stat">
          <span className="batch-stat-value">{batch.groups.length}</span>
          <span className="batch-stat-label">Groups</span>
        </div>
      </div>

      <div className="batch-groups">
        {batch.groups.map((group) => {
          const groupResults = batch.results.filter(r => group.documentIds.includes(r.id));
          const isExpanded = isGroupExpanded(group.id);
          return (
            <div key={group.id} className="batch-group">
              <div className="batch-group-header" onClick={() => toggleGroup(group.id)}>
                <div className="batch-group-icon">{group.icon}</div>
                <div className="batch-group-info">
                  <span className="batch-group-name">{group.name}</span>
                  <span className="batch-group-count">{group.description}</span>
                </div>
                <ChevronDown
                  className={`batch-group-chevron ${isExpanded ? "rotated" : ""}`}
                  aria-hidden="true"
                />
              </div>
              {isExpanded && (
                <div className="batch-group-items">
                  {groupResults.map((result) => (
                    <div
                      key={result.id}
                      className="batch-item"
                      onClick={() => {
                        const doc: Document = {
                          id: result.id,
                          title: result.title,
                          detail: `${result.confidence.toFixed(0)}% confidence · 1 page`,
                          snippet: result.recognizedText.slice(0, 120).replace(/\n+/g, " ") + (result.recognizedText.length > 120 ? "…" : ""),
                          kind: result.contentType === "unknown" ? "document" : result.contentType,
                          tag: result.contentType,
                          imageUrl: result.imageUrl,
                          pages: 1,
                          recognizedText: result.recognizedText,
                          cleanedText: result.cleanedText,
                          confidence: result.confidence,
                          createdAt: new Date().toLocaleDateString(undefined, { month: "short", day: "numeric" }),
                        };
                        setReviewDoc(doc);
                        setView("review");
                      }}
                    >
                      <div className="batch-item-thumbnail">
                        <img src={result.imageUrl} alt={result.title} className="batch-item-img" />
                        <span className="batch-item-confidence">{Math.round(result.confidence)}%</span>
                      </div>
                      <div className="batch-item-info">
                        <span className="batch-item-title">{result.title}</span>
                        <span className="batch-item-preview">{result.recognizedText.slice(0, 80)}{result.recognizedText.length > 80 ? "…" : ""}</span>
                      </div>
                      <ArrowRight className="batch-item-arrow" aria-hidden="true" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="batch-actions">
        <Button variant="outline" onClick={onBack}>
          <ArrowLeft aria-hidden="true" /> Back to library
        </Button>
      </div>
    </div>
  );
}

/* ---------- Library screen ---------- */
function LibraryScreen({
  documents,
  onOpenDocument,
  onNewScan,
  favoritesOnly = false,
}: {
  documents: Document[];
  onOpenDocument: (doc: Document) => void;
  onNewScan: () => void;
  favoritesOnly?: boolean;
}) {
  const rows = favoritesOnly
    ? documents.slice(0, 2)
    : documents.slice(0, 6);

  return (
    <div className="library-screen screen-enter">
      <PageTitle
        eyebrow={favoritesOnly ? "SAVED FOR LATER" : "YOUR WORKSPACE"}
        title={favoritesOnly ? "Favorites" : "Your library"}
        detail={
          favoritesOnly
            ? "The pages you reach for most."
            : `${documents.length} documents · Last updated just now`
        }
        action={
          <Button onClick={onNewScan}>
            <Plus aria-hidden="true" /> New scan
          </Button>
        }
      />
      <div className="library-toolbar">
        <div className="library-filter">
          <Search aria-hidden="true" />
          <span>Search your documents</span>
          <kbd>⌘ K</kbd>
        </div>
        <div className="library-sort">
          <span>Sort by</span>
          <Button variant="outline" size="sm">
            Last opened
            <ChevronDown aria-hidden="true" />
          </Button>
        </div>
      </div>
      <div className="library-banner">
        <span className="banner-icon"><Cloud aria-hidden="true" /></span>
        <span>
          <strong>Keep your originals, too.</strong>
          <small>
            Save original images and sync across devices with a paid plan.
          </small>
        </span>
        <Button variant="ghost" className="text-action">
          Explore plans
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>
      <div className="document-list-heading">
        <span>DOCUMENT</span>
        <span>TYPE</span>
        <span>PAGES</span>
        <span>LAST OPENED</span>
        <span aria-hidden="true" />
      </div>
      <DocumentList
        documents={rows}
        onOpenDocument={onOpenDocument}
        compact={false}
      />
      <div className="library-footnote">
        <span>
          <ShieldCheck aria-hidden="true" /> Your free library syncs text only
        </span>
        <span>{documents.length} items</span>
      </div>
    </div>
  );
}

/* ---------- Document list ---------- */
function DocumentList({
  documents,
  onOpenDocument,
  compact = false,
}: {
  documents: Document[];
  onOpenDocument: (doc: Document) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "document-list compact-list" : "document-list"}>
      {documents.map((doc) => (
        <Button
          variant="ghost"
          key={doc.id}
          className="document-row"
          onClick={() => onOpenDocument(doc)}
        >
          <span className="document-thumbnail">
            <DocumentGlyph kind={doc.kind} />
            <span className="thumb-lines">
              <i /><i /><i />
            </span>
          </span>
          <span className="document-name-cell">
            <strong>{doc.title}</strong>
            <small>{doc.snippet}</small>
          </span>
          <span className="document-type-cell">
            <span className={`type-dot type-${doc.kind}`} />
            {doc.tag}
          </span>
          <span className="document-pages-cell">{doc.pages} page{s(doc.pages)}</span>
          <span className="document-date-cell">{doc.createdAt}</span>
          <span className="document-open-icon">
            <ChevronRight aria-hidden="true" />
          </span>
        </Button>
      ))}
    </div>
  );
}

function s(n: number) {
  return n === 1 ? "" : "s";
}

function getInboxCount(documents: Document[]): number {
  return documents.filter(d => d.tag === "Scan").length;
}

/* ---------- Inbox ---------- */
function InboxScreen({ documents, onOpenDocument }: { documents: Document[]; onOpenDocument: (doc: Document) => void }) {
  const unsortedDocs = documents.filter(d => d.tag === "Scan");

  return (
    <div className="screen-enter">
      <PageTitle
        eyebrow="NEEDS A HOME"
        title="Inbox"
        detail={unsortedDocs.length === 0 ? "Everything is organized." : `${unsortedDocs.length} pages are waiting for a collection.`}
        action={
          unsortedDocs.length > 0 ? (
            <Button variant="outline"><Check aria-hidden="true" /> Sort all {unsortedDocs.length}</Button>
          ) : null
        }
      />
      <div className="inbox-callout">
        <span className="inbox-callout-icon"><Sparkles aria-hidden="true" /></span>
        <span>
          <strong>Suggestions are always yours to accept.</strong>
          <small>Scribe never moves a document without your say.</small>
        </span>
      </div>
      {unsortedDocs.length === 0 ? (
        <div className="search-empty-state">
          <span className="empty-search-icon"><Inbox aria-hidden="true" /></span>
          <strong>Your inbox is empty.</strong>
          <span>All your pages have a home.</span>
        </div>
      ) : (
        <div className="suggestion-list">
          {unsortedDocs.map((item) => (
            <div className="suggestion-row" key={item.id}>
              <span className="suggestion-page"><FileText aria-hidden="true" /></span>
              <span className="suggestion-copy">
                <strong>{item.title}</strong>
                <small>{item.snippet}</small>
              </span>
              <span className="suggested-collection">
                <FolderHeart aria-hidden="true" />
                <span>{item.kind === "receipt" ? "Receipts" : item.kind === "notes" ? "Notes" : "Documents"}</span>
                <ChevronDown aria-hidden="true" />
              </span>
              <Button variant="outline" size="sm" onClick={() => onOpenDocument(item)}>
                Review
              </Button>
              <Button variant="ghost" size="icon" title="Dismiss suggestion" onClick={(e) => {
                e.stopPropagation();
              }}>
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ---------- Search ---------- */
function SearchScreen({
  onOpenDocument,
  documents,
}: {
  onOpenDocument: () => void;
  documents: Document[];
}) {
  return (
    <div className="screen-enter search-screen">
      <PageTitle
        eyebrow="FIND A WORD, NOT A FOLDER"
        title="Search your pages"
        detail="Search titles, notes, receipts, and every recognized word."
      />
      <div className="search-box">
        <Search aria-hidden="true" />
        <span>Try “sourdough”, “meeting notes”, or a date…</span>
        <kbd>⌘ K</kbd>
      </div>
      <div className="search-filters">
        <span>FILTER BY</span>
        <Button variant="outline" size="sm">
          Any type
          <ChevronDown aria-hidden="true" />
        </Button>
        <Button variant="outline" size="sm">
          All dates
          <ChevronDown aria-hidden="true" />
        </Button>
        <Button variant="outline" size="sm">
          All collections
          <ChevronDown aria-hidden="true" />
        </Button>
      </div>
      <div className="search-empty-state">
        <span className="empty-search-icon"><Search aria-hidden="true" /></span>
        <strong>Your next search starts here.</strong>
        <span>Every page you scan becomes searchable text.</span>
      </div>
      <div className="search-example">
        <div className="search-example-heading">
          <span>RECENTLY OPENED</span>
          <Button variant="ghost" className="text-action" onClick={onOpenDocument}>
            Open a sample
            <ArrowRight aria-hidden="true" />
          </Button>
        </div>
        <DocumentList
          documents={documents.slice(0, 3)}
          onOpenDocument={onOpenDocument as (doc: Document) => void}
          compact
        />
      </div>
    </div>
  );
}

/* ---------- Collections ---------- */
function CollectionsScreen({ documents, onOpenDocument }: { documents: Document[]; onOpenDocument: (doc: Document) => void }) {
  const collections = [
    { name: "Receipts", tag: "receipt", icon: FileSpreadsheet, tone: "collection-mint" },
    { name: "Notes", tag: "notes", icon: BookOpen, tone: "collection-coral" },
    { name: "Personal", tag: "document", icon: LockKeyhole, tone: "collection-gold" },
    { name: "Forms", tag: "form", icon: ListChecks, tone: "collection-blue" },
  ];

  return (
    <div className="screen-enter">
      <PageTitle
        eyebrow="ORGANIZE YOUR LIBRARY"
        title="Collections"
        detail="Keep related pages together. Suggestions stay optional."
        action={
          <Button variant="outline"><Plus aria-hidden="true" /> New collection</Button>
        }
      />
      <div className="collection-grid">
        {collections.map(({ name, tag, icon: Icon, tone }) => {
          const colDocs = documents.filter(d => d.kind === tag || d.tag === name.toLowerCase());
          return (
            <Button
              variant="ghost"
              className={`collection-tile ${tone}`}
              key={name}
              onClick={() => {
                if (colDocs.length > 0) {
                  onOpenDocument(colDocs[0]);
                }
              }}
            >
              <span className="collection-icon"><Icon aria-hidden="true" /></span>
              <span className="collection-copy">
                <strong>{name}</strong>
                <small>{colDocs.length} documents</small>
              </span>
              <ArrowRight aria-hidden="true" />
            </Button>
          );
        })}
      </div>
      {collections.some(c => documents.filter(d => d.kind === c.tag || d.tag === c.name.toLowerCase()).length > 0) && (
        <div style={{ marginTop: 24 }}>
          <span className="eyebrow">BROWSE BY COLLECTION</span>
          <h2 style={{ fontFamily: "var(--font-display)", fontSize: "24px", fontWeight: 500, marginBottom: 16 }}>Choose a collection</h2>
        </div>
      )}
    </div>
  );
}

/* ---------- Settings ---------- */
function SettingsScreen({
  keepOnDevice,
  setKeepOnDevice,
  autoClean,
  setAutoClean,
}: {
  keepOnDevice: boolean;
  setKeepOnDevice: (value: boolean) => void;
  autoClean: boolean;
  setAutoClean: (value: boolean) => void;
}) {
  return (
    <div className="screen-enter settings-screen">
      <PageTitle
        eyebrow="YOUR ACCOUNT"
        title="Settings & privacy"
        detail="Choose what feels right for your documents."
      />
      <section className="settings-section">
        <div className="settings-section-heading">
          <span className="settings-icon"><ShieldCheck aria-hidden="true" /></span>
          <span>
            <strong>Privacy</strong>
            <small>You’re always in control of what leaves this device.</small>
          </span>
        </div>
        <div className="settings-row">
          <span className="settings-row-icon"><LockKeyhole aria-hidden="true" /></span>
          <span className="settings-row-copy">
            <strong>Keep everything on this device</strong>
            <small>
              OCR and cleanup stay offline. No page text or images are sent out.
            </small>
          </span>
          <Switch
            checked={keepOnDevice}
            onCheckedChange={setKeepOnDevice}
            aria-label="Keep everything on this device"
          />
        </div>
        <div className="settings-row">
          <span className="settings-row-icon"><WandSparkles aria-hidden="true" /></span>
          <span className="settings-row-copy">
            <strong>Auto-clean low-confidence pages</strong>
            <small>
              When a page is hard to read, Scribe can clean it on-device.
            </small>
          </span>
          <Switch
            checked={autoClean}
            onCheckedChange={setAutoClean}
            aria-label="Auto-clean low-confidence pages"
            disabled={keepOnDevice}
          />
        </div>
        <div className="settings-row settings-info-row">
          <span className="settings-row-icon"><Cloud aria-hidden="true" /></span>
          <span className="settings-row-copy">
            <strong>What leaves this device</strong>
            <small>
              Nothing on the free plan. OCR runs in your browser. Upgrade to sync
              across devices.
            </small>
          </span>
          <Button variant="ghost" className="text-action">
            View details
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </section>
      <section className="settings-section account-section">
        <div className="settings-section-heading">
          <span className="settings-icon"><Settings aria-hidden="true" /></span>
          <span>
            <strong>Account & data</strong>
            <small>Take your work with you.</small>
          </span>
        </div>
        <div className="settings-row">
          <span className="settings-row-icon"><Download aria-hidden="true" /></span>
          <span className="settings-row-copy">
            <strong>Export my data</strong>
            <small>Download your documents and edits in a portable archive.</small>
          </span>
          <Button variant="outline" size="sm">Export data</Button>
        </div>
        <div className="settings-row">
          <span className="settings-row-icon"><Languages aria-hidden="true" /></span>
          <span className="settings-row-copy">
            <strong>Language</strong>
            <small>English</small>
          </span>
          <Button variant="outline" size="sm">
            Change
            <ChevronDown aria-hidden="true" />
          </Button>
        </div>
      </section>
    </div>
  );
}

/* ---------- Review screen ---------- */
function ReviewScreen({
  doc,
  textVersion,
  setTextVersion,
  onBack,
  setDocuments,
  setReviewDoc,
}: {
  doc: Document;
  textVersion: "Cleaned" | "Original";
  setTextVersion: (version: "Cleaned" | "Original") => void;
  onBack: () => void;
  setDocuments: React.Dispatch<React.SetStateAction<Document[]>>;
  setReviewDoc: React.Dispatch<React.SetStateAction<Document | null>>;
}) {
  const [editTitle, setEditTitle] = useState(false);
  const [editBody, setEditBody] = useState(false);
  const [titleInput, setTitleInput] = useState(doc.title);
  const [bodyInput, setBodyInput] = useState(doc.cleanedText ?? doc.recognizedText ?? "");
  const [showChanges, setShowChanges] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exported, setExported] = useState(false);
  const [exportFormat, setExportFormat] = useState<"txt" | "pdf" | "docx">("txt");

  const displayText = textVersion === "Cleaned"
    ? (doc.cleanedText ?? doc.recognizedText ?? SAMPLE_TEXT)
    : (doc.recognizedText ?? SAMPLE_TEXT);

  const handleCopy = () => {
    navigator.clipboard.writeText(bodyInput || displayText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleExport = () => {
    const textToExport = bodyInput || displayText;
    const safeTitle = doc.title.replace(/[^a-z0-9]/gi, "_").toLowerCase();

    if (exportFormat === "txt") {
      const blob = new Blob([textToExport], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeTitle}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } else if (exportFormat === "pdf") {
      const pdfContent = generateSimplePDF(doc.title, textToExport);
      const url = URL.createObjectURL(pdfContent);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeTitle}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } else if (exportFormat === "docx") {
      const docxContent = generateDocx(doc.title, textToExport);
      const url = URL.createObjectURL(docxContent);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${safeTitle}.docx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }

    setExported(true);
    setTimeout(() => setExported(false), 2000);
  };

  const generateSimplePDF = (title: string, content: string) => {
    const lines = content.split("\n");
    const pdfLines = lines.map(l => `(${escapePDF(l)}) Tj`).join("\n");

    const pdf = `%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n5 0 obj\n<< /Length ${pdfLines.length} >>\nstream\nBT /F1 12 Tf 50 700 Td\n${pdfLines}\nET\nendstream\nendobj\nxref\n0 6\n0000000000 65535 f\n0000000010 00000 n\n0000000054 00000 n\n0000000115 00000 n\n0000000196 00000 n\n0000000265 00000 n\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${pdfLines.length + 200}\n%%EOF`;

    return new Blob([pdf], { type: "application/pdf" });
  };

  const escapePDF = (text: string) => {
    return text.replace(/[()\\]/g, "\\$&").replace(/\n/g, "\\n");
  };

  const generateDocx = (title: string, content: string) => {
    const escapedTitle = title.replace(/[&<>"']/g, (c) => { const map: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" }; return map[c] || c; });
    const escapedContent = content.split("\n").map(l => `<w:p><w:r><w:t>${escapePDF(l)}</w:t></w:r></w:p>`).join("");

    const docx = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:b/><w:t>${escapedTitle}</w:t></w:r></w:p>${escapedContent}</w:body></w:document>`;

    return new Blob([docx], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  };

  const handleTranslate = () => {
    alert("Translation feature coming soon. For now, here's your text preview:\n\n" + (bodyInput || displayText).slice(0, 200));
  };

  const handleSummarize = () => {
    const lines = (bodyInput || displayText).split(/\n+/).filter(l => l.trim());
    const summary = lines.slice(0, 3).join(" ") + (lines.length > 3 ? "..." : "");
    alert("Summary:\n\n" + summary);
  };

  const handleActionItems = () => {
    const lines = (bodyInput || displayText).split(/\n+/).filter(l => l.trim());
    const items = lines.filter(l => /\d/.test(l) || /total|amount|price|cost/i.test(l));
    alert("Action items:\n\n" + (items.length > 0 ? items.join("\n") : "No specific action items detected."));
  };

  const handleAddTags = () => {
    const newTag = window.prompt("Enter tags (comma-separated):", "");
    if (newTag) {
      const tags = newTag.split(",").map(t => t.trim()).filter(Boolean);
      setDocuments((prev) => prev.map(d => d.id === doc.id ? { ...d, tag: tags.join(", ") } : d));
      setReviewDoc((prev) => prev ? { ...prev, tag: tags.join(", ") } : null);
    }
  };

  const handleTitleSave = () => {
    setDocuments((prev) => prev.map(d => d.id === doc.id ? { ...d, title: titleInput } : d));
    setReviewDoc((prev) => prev ? { ...prev, title: titleInput } : null);
    setEditTitle(false);
  };

  const handleBodySave = () => {
    setDocuments((prev) => prev.map(d => d.id === doc.id ? { ...d, recognizedText: bodyInput, cleanedText: bodyInput } : d));
    setReviewDoc((prev) => prev ? { ...prev, recognizedText: bodyInput, cleanedText: bodyInput } : null);
    setEditBody(false);
  };

  return (
    <div className="review-screen screen-enter">
      <div className="review-heading-row">
        <div>
          <Button variant="ghost" className="back-link" onClick={onBack}>
            <ArrowLeft aria-hidden="true" /> All scans
          </Button>
          <span className="eyebrow">
            {doc.detail?.split("·")[0]} · {doc.pages} PAGE · {doc.createdAt}
          </span>
          {editTitle ? (
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <input
                type="text"
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                className="title-input"
                autoFocus
                onBlur={handleTitleSave}
                onKeyDown={(e) => e.key === "Enter" && handleTitleSave()}
              />
              <Button variant="ghost" size="icon" onClick={handleTitleSave}>
                <Check aria-hidden="true" />
              </Button>
              <Button variant="ghost" size="icon" onClick={() => setEditTitle(false)}>
                <X aria-hidden="true" />
              </Button>
            </div>
          ) : (
            <h1 onClick={() => { setEditTitle(true); setTitleInput(doc.title); }} style={{ cursor: "pointer" }}>{doc.title}</h1>
          )}
        </div>
        <div className="review-heading-actions">
          <Button variant="outline" onClick={handleCopy}>
            {copied ? "Copied!" : <><Share2 aria-hidden="true" />Share</>}
          </Button>
          <div style={{ position: "relative", display: "inline-block" }}>
            <Button onClick={() => {}}>
              {exported ? "Exported!" : <><Download aria-hidden="true" />Export</>}
            </Button>
            <div style={{
              position: "absolute",
              top: "100%",
              left: 0,
              minWidth: "120px",
              marginTop: 4,
              padding: 8,
              background: "var(--card)",
              border: "1px solid var(--border)",
              borderRadius: 6,
              boxShadow: "var(--shadow-soft)",
              zIndex: 50,
            }}>
              <label style={{ display: "block", padding: "6px 12px", cursor: "pointer", fontSize: 11, color: "var(--muted-foreground)" }}>
                <input type="radio" name="export-format" value="txt" checked={exportFormat === "txt"} onChange={(e) => setExportFormat("txt")} style={{ marginRight: 6 }} />TXT
              </label>
              <label style={{ display: "block", padding: "6px 12px", cursor: "pointer", fontSize: 11, color: "var(--muted-foreground)" }}>
                <input type="radio" name="export-format" value="pdf" checked={exportFormat === "pdf"} onChange={(e) => setExportFormat("pdf")} style={{ marginRight: 6 }} />PDF
              </label>
              <label style={{ display: "block", padding: "6px 12px", cursor: "pointer", fontSize: 11, color: "var(--muted-foreground)" }}>
                <input type="radio" name="export-format" value="docx" checked={exportFormat === "docx"} onChange={(e) => setExportFormat("docx")} style={{ marginRight: 6 }} />DOCX
              </label>
            </div>
          </div>
          <Button onClick={handleExport} style={{ marginLeft: 4 }}>
            GO
          </Button>
        </div>
      </div>

      <div className="review-toolbar">
        <div className="review-toolbar-tabs">
          <span className="toolbar-tab is-active">
            <FileImage aria-hidden="true" /> Scan + text
          </span>
          <span className="toolbar-tab">
            <BookOpen aria-hidden="true" /> Page 1 of 1
          </span>
        </div>
        <div className="review-toolbar-actions">
          <Button variant="ghost" size="icon" title="Copy text" onClick={handleCopy}>
            <Copy aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon" title="More document actions">
            <MoreHorizontal aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="review-columns">
        <section className="review-image-pane" aria-label="Original scan preview">
          <div className="pane-heading">
            <span>ORIGINAL SCAN</span>
            <span className="scan-quality">
              <span className="quality-dot" />
              {doc.confidence != null
                ? `Clear · ${doc.confidence.toFixed(0)}%`
                : "Clear · 96%"}
            </span>
          </div>
          <div className="scan-image-stage">
            {doc.imageUrl ? (
              <img
                src={doc.imageUrl}
                alt="Scanned document"
                className="max-w-full max-h-full rounded-sm object-contain"
              />
            ) : (
              <SampleReceipt />
            )}
          </div>
          <div className="image-pane-footer">
            <span>
              <ShieldCheck aria-hidden="true" /> Image not saved on Free
            </span>
            <Button variant="ghost" className="text-action">
              Keep original
              <ArrowRight aria-hidden="true" />
            </Button>
          </div>
        </section>

        <section className="review-text-pane" aria-label="Recognized text">
          <div className="text-pane-heading">
            <div>
              <span className="pane-heading-label">RECOGNIZED TEXT</span>
              <span className="cleaned-badge">
                <Sparkles aria-hidden="true" /> AI cleaned
              </span>
            </div>
            <div className="text-version-toggle">
              <Button
                variant="ghost"
                className={textVersion === "Original" ? "is-selected" : ""}
                onClick={() => setTextVersion("Original")}
              >
                Original
              </Button>
              <Button
                variant="ghost"
                className={textVersion === "Cleaned" ? "is-selected" : ""}
                onClick={() => setTextVersion("Cleaned")}
              >
                Cleaned
              </Button>
            </div>
          </div>

          {editBody ? (
            <div className="document-title-edit">
              <div>
                <span className="document-title-label">EDIT TEXT</span>
              </div>
              <textarea
                className="body-edit-textarea"
                value={bodyInput}
                onChange={(e) => setBodyInput(e.target.value)}
                rows={12}
              />
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 8 }}>
                <Button variant="ghost" size="icon" onClick={() => { setBodyInput(doc.cleanedText ?? doc.recognizedText ?? ""); setEditBody(false); }}>
                  <X aria-hidden="true" />
                </Button>
                <Button onClick={handleBodySave}>
                  <Check aria-hidden="true" /> Save
                </Button>
              </div>
            </div>
          ) : (
            <>
              <div className="document-title-edit">
                <div>
                  <span className="document-title-label">DOCUMENT TITLE</span>
                  <strong>{doc.title}</strong>
                </div>
                <Button variant="ghost" size="icon" onClick={() => setEditTitle(true)} title="Edit title">
                  <Pencil aria-hidden="true" />
                </Button>
              </div>
              <div className="recognized-copy">
                <p className="recognized-store">
                  {doc.kind === "receipt" ? "WESTSIDE MARKET & GOODS" : doc.title}
                </p>
                {doc.kind === "receipt" && (
                  <>
                    <p>1428 Juniper Ave · Oakland, CA</p>
                    <p className="recognized-date">
                      August 22, 2026 <span>10:42 AM</span>
                    </p>
                    <div className="recognized-rule" />
                    <p className="recognized-item">
                      <span>Organic sourdough</span>
                      <span>$8.50</span>
                    </p>
                    <p className="recognized-item">
                      <span>Seasonal greens</span>
                      <span>$6.00</span>
                    </p>
                    <p className="recognized-item">
                      <span>Whole milk · 1 gal</span>
                      <span>$5.25</span>
                    </p>
                    <p className="recognized-item">
                      <span>Stone fruit, loose</span>
                      <span>$4.80</span>
                    </p>
                    <div className="recognized-rule" />
                    <p className="recognized-total">
                      <span>TOTAL</span>
                      <strong>$24.55</strong>
                    </p>
                  </>
                )}
                {!doc.isSample && doc.recognizedText && (
                  <>
                    <div className="recognized-rule" />
                    <p className="recognized-body">
                      {textVersion === "Cleaned" ? (
                        (bodyInput || doc.cleanedText) ?? SAMPLE_TEXT
                      ) : (
                        (bodyInput || doc.recognizedText) ?? SAMPLE_TEXT
                      )}
                    </p>
                  </>
                )}
                <span className="version-caption">
                  {textVersion === "Cleaned"
                    ? "Spacing corrected · Original text preserved"
                    : "Original on-device recognition"}
                </span>
              </div>

              <div className="review-source-badge">
                <CheckCircle2 aria-hidden="true" />
                <span>
                  <strong>
                    {textVersion === "Cleaned" ? "Ready to use" : "Original text"}
                  </strong>
                  <small>
                    {textVersion === "Cleaned"
                      ? "Changes checked against the scan."
                      : "Your first-pass recognition, unchanged."}
                  </small>
                </span>
                <Button variant="ghost" size="sm" onClick={() => setShowChanges(!showChanges)}>
                  {showChanges ? "Hide changes" : "Show changes"}
                </Button>
              </div>

              {showChanges && doc.cleanedText && doc.recognizedText && (
                <div className="diff-view">
                  <div className="diff-header">
                    <span>Original → Cleaned</span>
                  </div>
                  <div className="diff-content">
                    <DiffView original={doc.recognizedText} cleaned={doc.cleanedText} />
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      </div>

      <div className="quick-actions">
        <span>USE THIS PAGE</span>
        <Button variant="outline" onClick={handleTranslate}><Languages aria-hidden="true" />Translate</Button>
        <Button variant="outline" onClick={handleSummarize}><Sparkles aria-hidden="true" />Summarize</Button>
        <Button variant="outline" onClick={handleActionItems}><ListChecks aria-hidden="true" />Action items</Button>
        <Button variant="outline" onClick={handleAddTags}><Tag aria-hidden="true" />Add tags</Button>
        {editBody ? (
          <Button variant="outline" onClick={() => setEditBody(false)}>Cancel edit</Button>
        ) : (
          <Button variant="outline" onClick={() => setEditBody(true)}><Pencil aria-hidden="true" />Edit text</Button>
        )}
      </div>
      <div className="review-page-strip">
        <span className="page-strip-label">
          PAGES <strong>1</strong>
        </span>
        <span className="page-thumbnail active_page">
          <span /><i /><i /><i />
        </span>
        <Button variant="ghost" size="icon" title="Add a page">
          <Plus aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

/* ---------- Diff view component ---------- */
function DiffView({ original, cleaned }: { original: string; cleaned: string }) {
  const origLines = original.split("\n");
  const cleanLines = cleaned.split("\n");
  const maxLen = Math.max(origLines.length, cleanLines.length);

  return (
    <div className="diff-table">
      {Array.from({ length: maxLen }).map((_, i) => {
        const oLine = origLines[i] || "";
        const cLine = cleanLines[i] || "";
        const same = oLine === cLine;
        return (
          <div key={i} className={`diff-row ${same ? "diff-same" : "diff-different"}`}>
            <span className="diff-line-num">{i + 1}</span>
            <span className={`diff-line ${same ? "" : "diff-orig-minus"}`}>{same ? oLine : `- ${oLine}`}</span>
            <span className={`diff-line ${same ? "" : "diff-clean-plus"}`}>{same ? "" : `+ ${cLine}`}</span>
          </div>
        );
      })}
    </div>
  );
}