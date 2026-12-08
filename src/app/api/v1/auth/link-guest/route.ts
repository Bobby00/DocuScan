import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { hashToken } from "@/lib/guest-session";

export async function POST(request: Request) {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("scribe_guest_token")?.value;

    if (!token) {
      return NextResponse.json({ error: "No guest session" }, { status: 401 });
    }

    const db = await getDb();
    const guest = await db.getGuestByToken(hashToken(token));

    if (!guest) {
      return NextResponse.json({ error: "Guest not found" }, { status: 404 });
    }

    const body = await request.json();
    const userId = body.guestId;

    if (!userId) {
      return NextResponse.json({ error: "Missing user id" }, { status: 400 });
    }

    // Link guest identity to user account
    await db.grantScans(userId, guest.id, 0, "guest_grant", `guest-link-${userId}`);

    // Move all guest documents to user account
    const docs = await db.listDocuments(null, guest.id);
    for (const doc of docs) {
      await db.updateDocument(doc.id, {
        owner_id: userId,
        guest_id: null,
      });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Link guest error:", error);
    return NextResponse.json({ error: "Failed to link guest" }, { status: 500 });
  }
}
