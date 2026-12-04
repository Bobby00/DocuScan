import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { hashToken } from "@/lib/guest-session";
import { ConsumeScanRequestSchema } from "@/lib/api-schemas";

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("scribe_guest_token")?.value;

    if (!token) {
      return NextResponse.json(
        { error: "No guest session found" },
        { status: 401 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const parseResult = ConsumeScanRequestSchema.safeParse(body);

    if (!parseResult.success) {
      return NextResponse.json(
        { error: "Invalid request payload", details: parseResult.error.format() },
        { status: 400 }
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

    const result = await db.consumeScan(
      null,
      guest.id,
      parseResult.data.idempotencyKey
    );

    return NextResponse.json({
      consumed: result.consumed,
      balance_after: result.balance_after,
      reason: result.reason,
    });
  } catch (error) {
    console.error("POST /v1/scans/consume error:", error);
    return NextResponse.json(
      { error: "Failed to consume scan" },
      { status: 500 }
    );
  }
}
