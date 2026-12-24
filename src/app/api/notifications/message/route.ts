import { FieldValue } from "firebase-admin/firestore";
import { NextRequest, NextResponse } from "next/server";
import { getAdminAuth, getAdminDb } from "@/lib/firebaseAdmin";
import { sendPushToUser } from "@/lib/pushNotifications";
import { blockedWith } from "@/lib/userBlocks";

export async function POST(request: NextRequest) {
  let uid: string;
  try {
    const token = request.headers.get("authorization")?.replace(/^Bearer /, "");
    if (!token) throw new Error("Missing token");
    uid = (await getAdminAuth().verifyIdToken(token, true)).uid;
  } catch {
    return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  }

  let chatId: unknown;
  let message: unknown;
  try {
    ({ chatId, message } = await request.json());
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  if (
    typeof chatId !== "string" || !chatId || chatId.includes("/") ||
    typeof message !== "string" || !message.trim()
  ) {
    return NextResponse.json({ error: "Invalid message notification." }, { status: 400 });
  }

  try {
    const db = getAdminDb();
    const chat = (await db.doc(`chats/${chatId}`).get()).data();
    const participants = Array.isArray(chat?.participants) ? chat.participants : [];
    const recipient = participants.find((participant): participant is string => participant !== uid && typeof participant === "string");
    if (!participants.includes(uid) || !recipient || chat?.legacyHistory) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 403 });
    }

    // Blocked either way: the rules already refuse the message, so don't alert anyone about it.
    if ((await blockedWith(db, uid, [recipient])).size) return NextResponse.json({ success: true });

    // The name comes from the account, not the request, so nobody can alert someone as "SNOWD Support".
    const sender = String((await db.doc(`users/${uid}`).get()).data()?.displayName || "").trim().slice(0, 60);

    await db.collection("notifications").add({
      uid: recipient,
      type: "message",
      title: `New message from ${sender || "your contact"}`,
      message: message.trim().slice(0, 240),
      preview: message.trim().slice(0, 240),
      chatId,
      jobId: chat?.jobId || "",
      read: false,
      createdAt: FieldValue.serverTimestamp(),
    });

    await sendPushToUser(recipient, {
      title: sender || "New message",
      body: message.trim().slice(0, 180),
      data: { chatId },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Message notification failed:", error);
    return NextResponse.json({ error: "Could not create message notification." }, { status: 500 });
  }
}
