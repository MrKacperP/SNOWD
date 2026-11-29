import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { verifyCardPaymentReadiness } from "@/lib/cardPaymentReadiness";
import { isPostLive, postMismatch, type JobPost } from "@/lib/jobPosts";
import { hasScheduleConflict } from "@/lib/workOrders";
import { SERVICE_LABELS, type Job, type OperatorProfile } from "@/lib/types";
import { OrderError, orderEvent, orderFailure, orderUser, pairChatId, validId } from "@/lib/workOrderServer";
import { sendWorkOrderEmail } from "@/lib/emailNotifications";
import { blockedWith } from "@/lib/userBlocks";

/**
 * An operator takes a homeowner's job post. The first one wins: the post closes and becomes a
 * confirmed work order between them, which then runs through the normal work order flow
 * (on my way → clearing → photo → payment).
 */
export async function POST(request: NextRequest) {
  try {
    const uid = await orderUser(request);
    const body = await request.json();
    if (!validId(body.postId) || !validId(body.requestId)) throw new OrderError("Invalid request.", 400);
    const db = getAdminDb();

    // Card readiness is checked with Stripe, which can't happen inside the transaction.
    const peek = (await db.doc(`jobPosts/${body.postId}`).get()).data() as JobPost | undefined;
    if (peek && (await blockedWith(db, uid, [peek.clientId])).size) throw new OrderError("This job post is no longer available.", 403);
    if (peek?.paymentMethod === "credit") {
      const me = (await db.doc(`users/${uid}`).get()).data() as OperatorProfile | undefined;
      if (!(await verifyCardPaymentReadiness(uid, me?.stripeConnectAccountId).catch(() => false)))
        throw new OrderError("This customer pays by card. Finish card payment setup to take it.");
    }

    const result = await db.runTransaction(async (tx) => {
      const requestRef = db.doc(`jobPostRequests/${uid}-accept-${body.requestId}`);
      const prior = await tx.get(requestRef);
      if (prior.exists) return prior.data() as { jobId: string; chatId: string; email?: { uid: string; title: string } };

      const postRef = db.doc(`jobPosts/${body.postId}`);
      const snap = await tx.get(postRef);
      if (!snap.exists) throw new OrderError("This job post no longer exists.", 404);
      const post = { ...snap.data(), id: snap.id } as JobPost;
      if (post.status === "claimed") throw new OrderError(post.operatorId === uid ? "You already accepted this job." : "Another operator accepted this job first.");
      if (!isPostLive(post)) throw new OrderError("This job post has closed.");

      const operator = { ...(await tx.get(db.doc(`users/${uid}`))).data(), uid } as OperatorProfile;
      if ((operator as { disabled?: boolean }).disabled) throw new OrderError("This account can’t take jobs.", 403);
      const mismatch = postMismatch(post, operator);
      if (mismatch) throw new OrderError(mismatch, 403);

      // Same overlap rule as accepting a direct booking: one confirmed visit at a time.
      await tx.get(db.doc(`operatorWorkLocks/${uid}`));
      const mine = (await tx.get(db.collection("jobs").where("operatorId", "==", uid))).docs.map((d) => ({ ...d.data(), id: d.id }) as Job);
      const candidate = { id: "new", scheduleMode: post.scheduleMode, scheduledDate: post.scheduledDate, scheduledTime: post.scheduledTime, estimatedDuration: 45 } as unknown as Job;
      if (hasScheduleConflict(candidate, mine)) throw new OrderError("This time overlaps another confirmed job of yours.");

      const counterRef = db.doc("counters/workOrders");
      const number = ((await tx.get(counterRef)).data()?.value || 1000) + 1;
      const chat = db.doc(`chats/${pairChatId(post.clientId, uid)}`);
      const chatExists = (await tx.get(chat)).exists;
      const ref = db.collection("jobs").doc();
      const now = FieldValue.serverTimestamp();
      const data = {
        clientId: post.clientId,
        operatorId: uid,
        chatId: chat.id,
        orderNumber: String(number),
        revision: 0,
        bookingInitiator: post.clientId,
        jobPostId: post.id,
        awaitingResponseFrom: null,
        status: "accepted",
        serviceTypes: post.serviceTypes,
        propertySize: post.propertySize,
        address: post.address,
        city: post.city,
        province: post.province,
        postalCode: post.postalCode,
        clientLat: post.lat,
        clientLng: post.lng,
        specialInstructions: post.specialInstructions,
        scheduleMode: post.scheduleMode,
        scheduledDate: post.scheduledDate || null,
        scheduledTime: post.scheduledTime,
        scheduleTimezone: post.scheduleTimezone,
        estimatedDuration: 45,
        price: post.price,
        operatorAmount: post.operatorAmount,
        platformFeeAmount: post.platformFeeAmount,
        pricingVersion: post.pricingVersion,
        ...(post.pricingPolicy ? { pricingPolicy: post.pricingPolicy } : {}),
        paymentMethod: post.paymentMethod,
        requiresCardPayment: post.paymentMethod === "credit",
        // The homeowner agreed to pay cash when they posted.
        cashPaymentAcknowledged: post.paymentMethod === "cash",
        paymentStatus: "pending",
        createdAt: now,
        updatedAt: now,
      };
      tx.set(counterRef, { value: number });
      tx.set(ref, data);
      tx.update(postRef, { status: "claimed", operatorId: uid, jobId: ref.id, claimedAt: now });
      if (chatExists) tx.update(chat, { jobId: ref.id, jobIds: FieldValue.arrayUnion(ref.id), openJobIds: FieldValue.arrayUnion(ref.id) });
      else tx.set(chat, { jobId: ref.id, jobIds: [ref.id], openJobIds: [ref.id], participants: [post.clientId, uid], unreadCount: { [post.clientId]: 0, [uid]: 0 }, createdAt: now });
      tx.set(db.doc(`jobs/${ref.id}/events/posted`), { title: `Job posted · ${post.serviceTypes.map((s) => SERVICE_LABELS[s]).join(", ")}`, actorId: post.clientId, createdAt: now });
      const email = orderEvent(tx, { ...data, id: ref.id } as unknown as Job, uid, "created", `Booking accepted · ${operator.businessName || operator.displayName || "An operator"} took your job post`);
      const out = { jobId: ref.id, chatId: chat.id, email: { uid: email.recipient, title: email.message } };
      tx.set(requestRef, out);
      return out;
    });
    if (result.email) await sendWorkOrderEmail(result.email.uid, result.jobId, result.email.title, "created").catch((error) => console.error("Work order email failed", error));
    return NextResponse.json({ jobId: result.jobId, chatId: result.chatId });
  } catch (error) {
    return orderFailure(error);
  }
}
