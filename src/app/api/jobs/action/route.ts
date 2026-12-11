import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { Job, OperatorProfile } from "@/lib/types";
import { hasScheduleConflict, dateMillis } from "@/lib/workOrders";
import { canAcceptPlatformPayments, getDistanceKm } from "@/lib/operatorDiscovery";
import {
  orderUser,
  validId,
  parseSchedule,
  OrderError,
  orderFailure,
  orderEvent,
} from "@/lib/workOrderServer";
import { sendWorkOrderEmail } from "@/lib/emailNotifications";
import { approximateOperatorLocation } from "@/lib/operatorLocation";
import { calculateTravelEta } from "@/lib/travelEta";
import { recomputeCompletedJobs } from "@/lib/publicProfileServer";

const NEARBY_ETA_KM = 1;

export async function POST(request: NextRequest) {
  try {
    const uid = await orderUser(request),
      body = await request.json();
    if (!validId(body.jobId) || !validId(body.requestId))
      throw new OrderError("Invalid work order action.", 400);
    const db = getAdminDb();
    let journey: Awaited<ReturnType<typeof calculateTravelEta>> | null = null;
    if (body.action === "en-route") {
      const origin = { lat: Number(body.operatorLat), lng: Number(body.operatorLng) };
      const accuracy = Number(body.operatorLocationAccuracy);
      if (!Number.isFinite(origin.lat) || Math.abs(origin.lat) > 90 || !Number.isFinite(origin.lng) || Math.abs(origin.lng) > 180 || !Number.isFinite(accuracy) || accuracy < 0 || accuracy > 10000)
        throw new OrderError("Share a valid current location to send your ETA.", 400);
      const destinationSnap = await db.doc(`jobs/${body.jobId}`).get();
      const destinationJob = destinationSnap.data() as Job | undefined;
      if (!destinationJob || destinationJob.operatorId !== uid)
        throw new OrderError("This work order belongs to another account.", 403);
      const clientLat = destinationJob.clientLat;
      const clientLng = destinationJob.clientLng;
      if (typeof clientLat !== "number" || !Number.isFinite(clientLat) || Math.abs(clientLat) > 90 || typeof clientLng !== "number" || !Number.isFinite(clientLng) || Math.abs(clientLng) > 180)
        throw new OrderError("The customer’s location is unavailable, so an ETA could not be calculated.");
      journey = await calculateTravelEta(origin, { lat: clientLat, lng: clientLng });
    }
    // An operator who confirms an ASAP visit from within 1 km of the customer gives them an ETA straight away.
    let nearby: { minutes: number; source: "route" | "estimate" } | null = null;
    if (body.action === "accept" && Number.isFinite(Number(body.operatorLat)) && Number.isFinite(Number(body.operatorLng))) {
      const origin = { lat: Number(body.operatorLat), lng: Number(body.operatorLng) };
      const pending = (await db.doc(`jobs/${body.jobId}`).get()).data() as Job | undefined;
      const destination = pending && typeof pending.clientLat === "number" && typeof pending.clientLng === "number" ? { lat: pending.clientLat, lng: pending.clientLng } : null;
      const km = destination ? getDistanceKm(origin, destination) : null;
      if (pending && destination && pending.operatorId === uid && pending.scheduleMode !== "scheduled" && km != null && km <= NEARBY_ETA_KM)
        nearby = await calculateTravelEta(origin, destination).catch(() => null);
    }
    const result = await db.runTransaction(async (tx) => {
      const ref = db.doc(`jobs/${body.jobId}`),
        snap = await tx.get(ref);
      if (!snap.exists) throw new OrderError("Work order not found.", 404);
      const job = { ...snap.data(), id: snap.id } as Job;
      const actor = (await tx.get(db.doc(`users/${uid}`))).data();
      const administrator = actor?.role === "admin" && !actor.disabled && body.action === "accept";
      if (actor?.disabled || (!administrator && ![job.clientId, job.operatorId].includes(uid)))
        throw new OrderError(
          "This work order belongs to another account.",
          403,
        );
      const receipt = db.doc(`jobs/${job.id}/actions/${body.requestId}`);
      if ((await tx.get(receipt)).exists) return { success: true, revision: job.revision || 0 };
      if ((job.revision || 0) !== body.revision)
        throw new OrderError(
          "This order changed. Review the latest information and try again.",
        );
      if (["cancelled", "completed"].includes(job.status))
        throw new OrderError(
          "This order is closed. Request a new order for new work.",
        );
      // Every scheduling/start decision reads and writes this shared lock. This
      // serializes simultaneous actions on DIFFERENT orders for one operator.
      const lock = db.doc(`operatorWorkLocks/${job.operatorId}`);
      await tx.get(lock);
      const others = (
        await tx.get(
          db.collection("jobs").where("operatorId", "==", job.operatorId),
        )
      ).docs.map((d) => ({ ...d.data(), id: d.id }) as Job);
      const operator = (
        await tx.get(db.doc(`users/${job.operatorId}`))
      ).data() as OperatorProfile;
      const isOperator = uid === job.operatorId,
        now = FieldValue.serverTimestamp();
      const update: Record<string, unknown> = {
        revision: (job.revision || 0) + 1,
        updatedAt: now,
      };
      let title = "";
      const ensureBookable = () => {
        if (
          !operator?.idVerified ||
          (job.paymentMethod !== "cash" && !canAcceptPlatformPayments(operator))
        )
          throw new OrderError(
            "The company must finish verification and payment setup before accepting this order.",
          );
        if (
          job.paymentMethod === "cash" &&
          uid === job.clientId &&
          !job.cashPaymentAcknowledged &&
          body.cashPaymentAcknowledged !== true
        )
          throw new OrderError(
            "Please agree to pay the operator in cash.",
            400,
          );
        if (
          job.paymentMethod === "cash" &&
          (uid === job.operatorId || administrator) &&
          !job.cashPaymentAcknowledged
        )
          throw new OrderError(
            "The customer must first agree to cash payment.",
          );
      };
      const ensureSchedule = (candidate: Job) => {
        if (
          candidate.scheduleMode !== "asap" &&
          candidate.scheduledTime !== "ASAP" &&
          dateMillis(candidate.scheduledDate) &&
          dateMillis(candidate.scheduledDate) <= Date.now()
        )
          throw new OrderError(
            "This requested time has passed. Propose a new time.",
          );
        if (hasScheduleConflict(candidate, others))
          throw new OrderError(
            "This appointment overlaps another confirmed work order. Choose a different time.",
          );
      };
      switch (body.action) {
        case "accept": {
          if (
            job.status !== "pending" ||
            job.scheduleProposal ||
            (!administrator && (job.awaitingResponseFrom || job.operatorId) !== uid)
          )
            throw new OrderError(
              "This request is not awaiting your acceptance.",
            );
          ensureBookable();
          ensureSchedule(job);
          Object.assign(update, {
            status: "accepted",
            awaitingResponseFrom: null,
            cashPaymentAcknowledged:
              job.paymentMethod === "cash" ? true : false,
            ...(nearby ? { nearbyEta: nearby.minutes, nearbyEtaAt: now } : {}),
          });
          title = nearby
            ? `Booking accepted · your shoveler is under 1 km away, about ${nearby.minutes} ${nearby.minutes === 1 ? "minute" : "minutes"}`
            : "Booking accepted";
          break;
        }
        case "decline": {
          if (
            job.status !== "pending" ||
            (job.awaitingResponseFrom || job.operatorId) !== uid
          )
            throw new OrderError("This request is not awaiting your response.");
          Object.assign(update, {
            status: "cancelled",
            declinedBy: uid,
            cancelledBy: uid,
            cancelledAt: now,
            cancellationNotice: true,
            cancellationSeenAt: null,
            awaitingResponseFrom: null,
            scheduleProposal: null,
          });
          title = "Booking declined";
          break;
        }
        case "propose-time": {
          if (!["pending", "accepted"].includes(job.status))
            throw new OrderError(
              "Only requested or upcoming work can be rescheduled.",
            );
          if (
            job.status === "pending" &&
            (job.awaitingResponseFrom || job.operatorId) !== uid
          )
            throw new OrderError("Wait for the other participant to respond.");
          if (job.scheduleProposal)
            throw new OrderError(
              "Respond to the existing time proposal first.",
            );
          if (
            !isOperator &&
            job.paymentMethod === "cash" &&
            !job.cashPaymentAcknowledged
          ) {
            if (body.cashPaymentAcknowledged !== true)
              throw new OrderError(
                "Agree to cash payment before proposing a time.",
                400,
              );
            update.cashPaymentAcknowledged = true;
          }
          const schedule = parseSchedule(body);
          ensureSchedule({ ...job, ...schedule } as unknown as Job);
          const recipientId = isOperator ? job.clientId : job.operatorId;
          Object.assign(update, {
            scheduleProposal: {
              ...schedule,
              id: body.requestId,
              proposedBy: uid,
              recipientId,
            },
            ...(job.status === "pending"
              ? { awaitingResponseFrom: recipientId }
              : {}),
          });
          title = "New time proposed · approval needed";
          break;
        }
        case "approve-time":
        case "decline-time": {
          const proposal = job.scheduleProposal;
          if (
            !proposal ||
            proposal.recipientId !== uid ||
            proposal.id !== body.proposalId
          )
            throw new OrderError(
              "This proposal has changed or is no longer awaiting your response.",
            );
          if (body.action === "approve-time") {
            ensureBookable();
            const {
              scheduleMode,
              scheduledDate,
              scheduledTime,
              scheduleTimezone,
            } = proposal;
            const schedule = {
              scheduleMode,
              scheduledDate,
              scheduledTime,
              scheduleTimezone,
            };
            ensureSchedule({ ...job, ...schedule });
            Object.assign(update, schedule, {
              status: "accepted",
              awaitingResponseFrom: null,
              cashPaymentAcknowledged:
                job.paymentMethod === "cash" ? true : false,
            });
            title = "New appointment approved";
          } else {
            if (job.status === "pending")
              update.awaitingResponseFrom = proposal.proposedBy;
            title = "Time change declined · original request retained";
          }
          update.scheduleProposal = null;
          break;
        }
        case "return-to-confirmed": {
          if (!isOperator)
            throw new OrderError("Only the assigned operator can change the arrival status.", 403);
          if (job.status !== "en-route")
            throw new OrderError("Only an on-the-way visit can return to confirmed.");
          Object.assign(update, {
            status: "accepted",
            eta: FieldValue.delete(),
            etaSource: FieldValue.delete(),
            estimatedArrivalAt: FieldValue.delete(),
            operatorLat: FieldValue.delete(),
            operatorLng: FieldValue.delete(),
            operatorLocationAccuracy: FieldValue.delete(),
            operatorApproxLat: FieldValue.delete(),
            operatorApproxLng: FieldValue.delete(),
            operatorLocationRadiusKm: FieldValue.delete(),
            operatorLocationUpdatedAt: FieldValue.delete(),
          });
          title = "Operator returned visit to confirmed";
          break;
        }
        case "en-route":
        case "in-progress": {
          if (!isOperator)
            throw new OrderError(
              "Only the assigned operator can process work.",
              403,
            );
          if (job.scheduleProposal)
            throw new OrderError(
              "Resolve the proposed time change before starting work.",
            );
          if (
            !(body.action === "en-route"
              ? job.status === "accepted"
              : ["accepted", "en-route"].includes(job.status))
          )
            throw new OrderError("This work order cannot move to that step.");
          if (
            job.paymentMethod !== "cash" &&
            !["held", "paid"].includes(job.paymentStatus)
          )
            throw new OrderError(
              "The customer must authorize card payment before work starts.",
            );
          if (
            others.some(
              (other) =>
                other.id !== job.id &&
                ["en-route", "in-progress"].includes(other.status),
            )
          )
            throw new OrderError(
              "Finish the order already underway before starting this one.",
            );
          update.status = body.action;
          if (body.action === "en-route") {
            if (!journey) throw new OrderError("Calculate an ETA before leaving.");
            Object.assign(update, {
              eta: journey.minutes,
              etaSource: journey.source,
              estimatedArrivalAt: new Date(Date.now() + journey.minutes * 60000),
              nearbyEta: FieldValue.delete(),
              nearbyEtaAt: FieldValue.delete(),
              ...approximateOperatorLocation(Number(body.operatorLat), Number(body.operatorLng), Number(body.operatorLocationAccuracy)),
              operatorLocationUpdatedAt: now,
              operatorLat: FieldValue.delete(),
              operatorLng: FieldValue.delete(),
              operatorLocationAccuracy: FieldValue.delete(),
            });
          }
          if (body.action === "in-progress") Object.assign(update, {
            startTime: now,
            operatorLat: FieldValue.delete(),
            operatorLng: FieldValue.delete(),
            operatorLocationAccuracy: FieldValue.delete(),
            operatorApproxLat: FieldValue.delete(),
            operatorApproxLng: FieldValue.delete(),
            operatorLocationRadiusKm: FieldValue.delete(),
            operatorLocationUpdatedAt: FieldValue.delete(),
          });
          title =
            body.action === "en-route"
              ? `Operator is on the way · ETA ${journey?.minutes} ${journey?.minutes === 1 ? "minute" : "minutes"}`
              : "Work started";
          break;
        }
        case "photo": {
          if (!isOperator || job.status !== "in-progress")
            throw new OrderError(
              "Start work before submitting completion proof.",
            );
          // Either a small inline image (website) or a full-size photo the app uploaded to Storage.
          const photo = body.completionPhotoUrl;
          const inline = typeof photo === "string" && /^data:image\/(jpeg|png|webp);base64,/.test(photo) && photo.length <= 700000;
          // A Storage photo must be in this job's own folder, not another job's proof.
          const stored = typeof photo === "string" && photo.length < 2048 && photo.startsWith("https://firebasestorage.googleapis.com/") && photo.includes(`/o/completion-photos%2F${encodeURIComponent(job.id)}%2F`);
          if (!inline && !stored)
            throw new OrderError("Choose an image smaller than 500 KB.", 400);
          update.completionPhotoUrl = body.completionPhotoUrl;
          if (job.paymentMethod === "cash" || job.paymentStatus === "paid") {
            Object.assign(update, { status: "completed", completionTime: now });
            title = job.paymentMethod === "cash" && job.paymentStatus !== "paid"
              ? "Work completed · cash payment due" : "Work completed";
          } else title = "Completion photo submitted";
          break;
        }
        case "complete": {
          if (
            !isOperator ||
            job.status !== "in-progress" ||
            !job.completionPhotoUrl
          )
            throw new OrderError(
              "Start work and submit photo proof before completing the order.",
            );
          if (job.paymentMethod !== "cash" && job.paymentStatus !== "paid")
            throw new OrderError(
              "Card payment must be captured before completing the order.",
            );
          Object.assign(update, { status: "completed", completionTime: now });
          title =
            job.paymentMethod === "cash" && job.paymentStatus !== "paid"
              ? "Work completed · cash payment due"
              : "Work completed";
          break;
        }
        default:
          throw new OrderError("Unknown work order action.", 400);
      }
      tx.set(lock, { updatedAt: now });
      if (administrator) {
        tx.set(db.collection("adminActivity").doc(), { actorUid: uid, type: "Job", targetId: job.id, description: "Approved work order", createdAt: now });
        tx.set(db.collection("notifications").doc(), { uid: job.operatorId, jobId: job.id, type: "job", title: "Booking approved by support", message: "SNOWD approved this booking for your company.", read: false, createdAt: now });
      }
      tx.update(ref, update);
      tx.set(receipt, { action: body.action, createdAt: now });
      const email = orderEvent(
        tx,
        job,
        uid,
        body.requestId,
        title,
        body.action === "photo" ? update.completionPhotoUrl as string : undefined,
        {
          ...(body.action === "en-route" ? { type: "eta-update" as const, metadata: { eta: journey?.minutes } } : {}),
          terminal: ["completed", "cancelled"].includes(update.status as string),
        },
      );
      return { success: true, revision: update.revision, eta: body.action === "en-route" ? journey?.minutes : undefined, email: { uid: email.recipient, title: email.message, eventId: body.requestId }, completedBy: update.status === "completed" ? job.operatorId : undefined };
    });
    if (result.email) await sendWorkOrderEmail(result.email.uid, String(body.jobId), result.email.title, result.email.eventId).catch(error => console.error("Work order email failed", error));
    // Replying to a request settles it, so its alerts leave the operator's notification center.
    if (["accept", "decline"].includes(body.action)) {
      const unread = await db.collection("notifications").where("uid", "==", uid).where("jobId", "==", body.jobId).where("read", "==", false).get().catch(() => null);
      if (unread?.size) {
        const batch = db.batch();
        unread.docs.forEach(item => batch.update(item.ref, { read: true }));
        await batch.commit().catch(error => console.error("Could not clear request notifications", error));
      }
    }
    // The operator's "jobs done" count is server-owned: recount it whenever a job completes.
    if (result.completedBy) await recomputeCompletedJobs(result.completedBy, db).catch(error => console.error("Completed job count failed", error));
    // Internal fields stay on the server.
    const response: Record<string, unknown> = { ...result };
    delete response.email;
    delete response.completedBy;
    return NextResponse.json(response);
  } catch (error) {
    return orderFailure(error);
  }
}
