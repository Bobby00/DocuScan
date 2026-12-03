import { NextResponse } from "next/server";
import { getOrCreateGuestSession, GUEST_COOKIE_NAME } from "@/lib/guest-session";
import { GuestSessionRequestSchema } from "@/lib/api-schemas";
import { getDb } from "@/lib/db";

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const parseResult = GuestSessionRequestSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid request payload", details: parseResult.error.format() },
        { status: 400 }
      );
    }

    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0] ||
      request.headers.get("x-real-ip") ||
      "127.0.0.1";

    const { guest, token, isNew } = await getOrCreateGuestSession({
      fingerprint: parseResult.data.fingerprint,
      ip,
    });

    const db = await getDb();
    const quota = await db.getQuotaBalance(null, guest.id);

    const response = NextResponse.json({
      guestId: guest.id,
      token,
      isNew,
      balance: quota.balance,
    });

    // Set HTTP-only cookie valid for 1 year
    response.cookies.set(GUEST_COOKIE_NAME, token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 365 * 24 * 60 * 60,
      path: "/",
    });

    return response;
  } catch (error) {
    console.error("POST /v1/guest/session error:", error);
    return NextResponse.json(
      { error: "Failed to initialize guest session" },
      { status: 500 }
    );
  }
}
