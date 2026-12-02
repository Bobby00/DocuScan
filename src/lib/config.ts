// Tunable numbers for Scribe. Keep every limit/threshold/duration here so it can
// be changed in one place (and overridden via environment variables later).
// Spec reference: section 1.2 (D1-D22) and section 6 (quota / OCR / AI limits).

export const CONFIG = {
  // Scans and quota (D1-D4)
  GUEST_SCAN_LIMIT: 5,            // total scans for a guest
  FREE_MONTHLY_SCANS: 30,         // monthly scans for free accounts
  SIGNUP_BONUS_SCANS: 5,
  REFERRAL_REWARD_SCANS: 3,
  REFERRAL_MONTHLY_CAP: 5,

  // Guest page gate (D6)
  GUEST_MAX_DOC_PAGES: 20,        // max pages a guest may start
  GUEST_HOLD_DAYS: 7,             // locked pages held this long before deletion

  // Counter chip states (D3)
  COUNTER_AMBER_AT: 2,            // turns amber at 2 left
  COUNTER_RED_AT: 1,              // turns red at 1 left

  // AI cleanup (D9-D13)
  AI_CLEANUPS_FREE_PER_MONTH: 20, // free account AI cleanups per month
  AI_PAGE_BUDGET_USD: 0.02,       // per-page cleanup budget
  AI_DAILY_GUEST_BUDGET_USD: 0.10, // daily guest cloud-cleanup budget

  // OCR quality routing (6.2)
  CONFIDENCE_ESCALATION_TARGET: 0.15, // target share of pages escalated to cleanup

  // Product identity
  PRODUCT_NAME: "Scribe",
} as const;

export type ConfigKey = keyof typeof CONFIG;

function envNumber(key: string, fallback: number): number {
  if (typeof process === "undefined") return fallback;
  const raw = (process.env as Record<string, string | undefined>)[`NEXT_PUBLIC_${key}`];
  if (raw === undefined || raw === "") return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

// Resolve a config value, honoring NEXT_PUBLIC_* environment overrides.
export function getConfig(key: ConfigKey): number {
  return envNumber(key, Number(CONFIG[key]));
}

export function getGuestScanLimit(): number {
  return getConfig("GUEST_SCAN_LIMIT");
}
export function getGuestMaxDocPages(): number {
  return getConfig("GUEST_MAX_DOC_PAGES");
}
export function getGuestHoldDays(): number {
  return getConfig("GUEST_HOLD_DAYS");
}
export function getCounterAmberAt(): number {
  return getConfig("COUNTER_AMBER_AT");
}
export function getCounterRedAt(): number {
  return getConfig("COUNTER_RED_AT");
}
