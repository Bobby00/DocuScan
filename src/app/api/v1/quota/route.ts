import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { hashToken } from "@/lib/guest-session";

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("scribe_guest_token")?.value;

    if (!token) {
      return NextResponse.json(
        { error: "No guest session found" },
        { status: 401 }
      );
    }

    const db = await getDb();
    const guest = await db.getGuestByToken(hashToken(token));

    if (!guest) {
      return NextResponse.json(
        { error: "Guest session not found" },
        { status: 404 }
      );
    }

    const quota = await db.getQuotaBalance(null, guest.id);

    return NextResponse.json({
      balance: quota.balance,
      tier: quota.tier,
      next_reset: quota.next_reset,
      chip: quota.chip,
    });
  } catch (error) {
    console.error("GET /v1/quota error:", error);
    return NextResponse.json(
      { error: "Failed to fetch quota" },
      { status: 500 }
    );
  }
}
