import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import type { JobPost } from "@/lib/jobPosts";
import { OrderError, orderFailure, orderUser, validId } from "@/lib/workOrderServer";

/** A homeowner takes down their open job post. Once an operator accepted it, cancel the work order instead. */
export async function POST(request: NextRequest) {
  try {
    const uid = await orderUser(request);
    const body = await request.json();
    if (!validId(body.postId)) throw new OrderError("Invalid request.", 400);
    const db = getAdminDb();
    await db.runTransaction(async (tx) => {
      const ref = db.doc(`jobPosts/${body.postId}`);
      const snap = await tx.get(ref);
      const post = snap.data() as JobPost | undefined;
      if (!post || post.clientId !== uid) throw new OrderError("Job post not found.", 404);
      if (post.status === "claimed") throw new OrderError("An operator already accepted this job. Cancel it from the work order.");
      if (post.status !== "open") return;
      tx.update(ref, { status: "cancelled", cancelledAt: FieldValue.serverTimestamp() });
    });
    return NextResponse.json({ success: true });
  } catch (error) {
    return orderFailure(error);
  }
}
