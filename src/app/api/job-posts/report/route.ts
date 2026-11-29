import { NextRequest, NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { pushToAdmins } from "@/lib/adminPush";
import type { JobPost } from "@/lib/jobPosts";
import { OrderError, orderFailure, orderUser, validId } from "@/lib/workOrderServer";

const REASONS: Record<string, string> = {
  "inappropriate-content": "Inappropriate or offensive content",
  fraud: "Scam or fraud",
  safety: "Unsafe request",
  harassment: "Harassment or threats",
  other: "Something else",
};

/**
 * An operator reports a job post or blocks the homeowner who posted it. Board posts don't reveal
 * who posted them, so this runs on the server. A report goes to the admin team's `claims` queue
 * (reviewed within 24 hours) and hides that post for the reporter; a block hides all of that
 * homeowner's posts and stops messages both ways, same as blocking from a chat.
 */
export async function POST(request: NextRequest) {
  try {
    const uid = await orderUser(request);
    const body = await request.json();
    if (!validId(body.postId)) throw new OrderError("Invalid request.", 400);
    const action = body.action === "block" ? "block" : "report";
    const db = getAdminDb();
    const post = (await db.doc(`jobPosts/${body.postId}`).get()).data() as JobPost | undefined;
    if (!post) throw new OrderError("This job post no longer exists.", 404);
    if (post.clientId === uid) throw new OrderError("You can't report your own post.", 400);
    const me = (await db.doc(`users/${uid}`).get()).data();
    if (me?.role !== "operator") throw new OrderError("Only operators can report job posts.", 403);

    if (action === "block") {
      await db.doc(`userBlocks/${uid}/users/${post.clientId}`).set({ createdAt: FieldValue.serverTimestamp(), source: "job-post" });
      return NextResponse.json({ ok: true });
    }

    const type = typeof body.reason === "string" && REASONS[body.reason] ? body.reason : "other";
    const details = typeof body.details === "string" ? body.details.trim().slice(0, 1000) : "";
    const reportRef = db.doc(`jobPostReports/${body.postId}_${uid}`);
    if ((await reportRef.get()).exists) return NextResponse.json({ ok: true });
    const claimRef = db.collection("claims").doc();
    const batch = db.batch();
    batch.set(claimRef, {
      claimantId: uid,
      claimantRole: "operator",
      againstId: post.clientId,
      claimantName: me?.displayName || "Operator",
      title: REASONS[type],
      jobId: "",
      jobPostId: body.postId,
      chatId: "",
      messageId: "",
      type,
      description: [details, `Reported job post: ${post.specialInstructions || "(no notes)"} · ${post.city}`].filter(Boolean).join("\n\n"),
      status: "open",
      source: "job-board",
      photoUrls: [],
      adminNotes: "",
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    batch.set(reportRef, { postId: body.postId, reporterId: uid, claimId: claimRef.id, createdAt: FieldValue.serverTimestamp() });
    batch.set(db.collection("adminNotifications").doc(), {
      type: "support", title: "Job post reported", message: `${me?.displayName || "An operator"} reported a job post in ${post.city}: ${REASONS[type]}`,
      uid: post.clientId, actionRequired: true, read: false, priority: "high", meta: { claimId: claimRef.id, postId: body.postId }, createdAt: FieldValue.serverTimestamp(),
    });
    await batch.commit();
    await pushToAdmins({ category: "support", title: "Job post reported", body: `${REASONS[type]} · ${post.city}`, excludeUid: uid }).catch(() => {});
    return NextResponse.json({ ok: true });
  } catch (error) {
    return orderFailure(error);
  }
}
