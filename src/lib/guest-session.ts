import { createHash, randomBytes } from "crypto";
import { cookies } from "next/headers";
import { getDb } from "./db";
import { getGuestScanLimit } from "./config";
import type { GuestIdentity } from "./db/types";

export const GUEST_COOKIE_NAME = "scribe_guest_token";

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateToken(): string {
  return randomBytes(32).toString("hex");
}

/**
 * Resolves the guest identity from cookie or auth token, creating a new guest
 * identity and granting the initial guest quota if this is their first visit.
 */
export async function getOrCreateGuestSession(params?: {
  fingerprint?: string;
  ip?: string;
}): Promise<{ guest: GuestIdentity; token: string; isNew: boolean }> {
  const cookieStore = await cookies();
  let rawToken = cookieStore.get(GUEST_COOKIE_NAME)?.value;
  const db = await getDb();

  if (rawToken) {
    const hashed = hashToken(rawToken);
    const existing = await db.getGuestByToken(hashed);
    if (existing) {
      await db.updateGuestLastSeen(existing.id);
      return { guest: existing, token: rawToken, isNew: false };
    }
  }

  // Generate new guest token
  rawToken = generateToken();
  const tokenHash = hashToken(rawToken);
  const ipHash = params?.ip ? hashToken(params.ip) : undefined;
  const fingerprintHash = params?.fingerprint
    ? hashToken(params.fingerprint)
    : undefined;

  const guest = await db.createGuestIdentity({
    token_hash: tokenHash,
    ip_hash: ipHash,
    fingerprint_hash: fingerprintHash,
  });

  // Grant initial guest scan limit (e.g. 5 scans)
  const initialLimit = getGuestScanLimit();
  await db.grantScans(
    null,
    guest.id,
    initialLimit,
    "guest_grant",
    `guest_grant:${guest.id}`
  );

  return { guest, token: rawToken, isNew: true };
}
