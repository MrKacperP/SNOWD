import { NextRequest, NextResponse } from "next/server";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { parseServiceLocation } from "@/lib/serviceLocations";
import { quoteMarketplace } from "@/lib/marketplacePricing";
import { sendPushToUser } from "@/lib/pushNotifications";
import { ASAP_POST_HOURS, isPostLive, OFFER_MAX, OFFER_MIN, postMismatch, toBoardPost, type JobPost } from "@/lib/jobPosts";
import { SHOVELING_SERVICES, SERVICE_LABELS, type ClientProfile, type OperatorProfile, type ServiceType } from "@/lib/types";
import { OrderError, orderFailure, orderUser, parseSchedule, validId } from "@/lib/workOrderServer";
import type { MarketplacePolicy } from "@/lib/admin/pricing";
import { blockedWith } from "@/lib/userBlocks";

const BOOKABLE = SHOVELING_SERVICES.map(([value]) => value as ServiceType);
const money = (n: number) => `$${n % 1 ? n.toFixed(2) : n}`;

/**
 * GET: a homeowner gets their own posts (newest first); an operator gets the open posts they can
 * take right now, nearest first, without street address or customer identity.
 */
export async function GET(request: NextRequest) {
  try {
    const uid = await orderUser(request);
    const db = getAdminDb();
    const me = (await db.doc(`users/${uid}`).get()).data() as (OperatorProfile | ClientProfile) | undefined;
    if (me?.role === "client") {
      const snap = await db.collection("jobPosts").where("clientId", "==", uid).get();
      const posts = snap.docs.map((d) => serialize({ ...d.data(), id: d.id } as JobPost));
      posts.sort((a, b) => b.createdAt - a.createdAt);
      return NextResponse.json({ posts: posts.slice(0, 50) });
    }
    if (me?.role !== "operator") throw new OrderError("Only homeowners and operators use the job board.", 403);
    const operator = { ...me, uid } as OperatorProfile;
    const snap = await db.collection("jobPosts").where("status", "==", "open").get();
    const now = Date.now();
    const live = snap.docs
      .map((d) => ({ ...d.data(), id: d.id }) as JobPost)
      .filter((p) => isPostLive(p, now) && p.clientId !== uid && !postMismatch(p, operator));
    // Leave out homeowners blocked either way, and posts this operator reported.
    const blocked = await blockedWith(db, uid, live.map((p) => p.clientId));
    const reported = live.length ? await db.getAll(...live.map((p) => db.doc(`jobPostReports/${p.id}_${uid}`))) : [];
    const board = live
      .filter((p, i) => !blocked.has(p.clientId) && !reported[i]?.exists)
      .map((p) => toBoardPost(p, operator));
    // Soonest needed first (ASAP before scheduled), then nearest.
    board.sort((a, b) => (a.scheduledAt || 0) - (b.scheduledAt || 0) || (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999));
    return NextResponse.json({ posts: board, available: operator.idVerified === true });
  } catch (error) {
    return orderFailure(error);
  }
}

/** POST: a homeowner posts a job with their own price; every operator who can take it is notified. */
export async function POST(request: NextRequest) {
  try {
    const uid = await orderUser(request);
    const body = await request.json();
    if (!validId(body.requestId)) throw new OrderError("Invalid request.", 400);
    const db = getAdminDb();
    const requestRef = db.doc(`jobPostRequests/${uid}-${body.requestId}`);
    const prior = await requestRef.get();
    if (prior.exists) return NextResponse.json(prior.data());

    const client = { ...(await db.doc(`users/${uid}`).get()).data(), uid } as ClientProfile;
    if (client.role !== "client") throw new OrderError("Only homeowners can post jobs.", 403);
    if ((client as { disabled?: boolean }).disabled) throw new OrderError("This account can’t post jobs.", 403);

    let location;
    try {
      location = parseServiceLocation(body.serviceLocation);
    } catch (error) {
      throw new OrderError((error as Error).message, 400);
    }
    if (typeof location.lat !== "number" || typeof location.lng !== "number")
      throw new OrderError("This address has no map location yet. Edit it in Profile → Properties, then try again.", 400);

    const services: ServiceType[] = Array.isArray(body.serviceTypes)
      ? [...new Set<ServiceType>(body.serviceTypes.filter((s: unknown): s is ServiceType => typeof s === "string" && BOOKABLE.includes(s as ServiceType)))]
      : [];
    if (!services.length) throw new OrderError("Choose at least one area to clear.", 400);
    if (!["cash", "credit"].includes(body.paymentMethod)) throw new OrderError("Choose cash or card.", 400);
    const offer = Number(body.offer);
    if (!Number.isFinite(offer) || offer < OFFER_MIN || offer > OFFER_MAX || Math.round(offer * 100) !== offer * 100)
      throw new OrderError(`Set a price between ${money(OFFER_MIN)} and ${money(OFFER_MAX)}.`, 400);
    const notes = typeof body.specialInstructions === "string" ? body.specialInstructions.trim().slice(0, 500) : "";

    const schedule = parseSchedule(body);
    const policy = (await db.doc("settings/marketplacePricing").get()).data() as MarketplacePolicy | undefined;
    const quote = quoteMarketplace(offer, body.paymentMethod, policy);
    if (body.expectedPrice === undefined || Number(body.expectedPrice) !== quote.price)
      throw new OrderError("The fees changed. Review the new total and post again.");

    // Only a handful of open posts at once, so the board stays real work and not spam.
    const mine = await db.collection("jobPosts").where("clientId", "==", uid).where("status", "==", "open").get();
    if (mine.docs.filter((d) => isPostLive(d.data() as JobPost)).length >= 3)
      throw new OrderError("You already have 3 open job posts. Cancel one or wait for an operator to accept.");

    const expires =
      schedule.scheduleMode === "scheduled" && schedule.scheduledDate
        ? schedule.scheduledDate
        : Timestamp.fromMillis(Date.now() + ASAP_POST_HOURS * 3600000);
    const ref = db.collection("jobPosts").doc();
    const post: Omit<JobPost, "id"> = {
      clientId: uid,
      status: "open",
      serviceTypes: services,
      propertySize: location.propertySize || client.propertyDetails?.propertySize || "medium",
      address: location.address,
      city: location.city,
      province: location.province,
      postalCode: location.postalCode,
      lat: location.lat,
      lng: location.lng,
      specialInstructions: notes,
      ...schedule,
      scheduleMode: schedule.scheduleMode as "asap" | "scheduled",
      offer,
      ...quote,
      paymentMethod: body.paymentMethod,
      notifiedCount: 0,
      createdAt: FieldValue.serverTimestamp(),
      expiresAt: expires,
    };

    // Everyone who could accept it hears about it, like a ride request going out to nearby drivers.
    const candidates = (await db.collection("users").where("role", "==", "operator").get()).docs
      .map((d) => ({ ...d.data(), uid: d.id }) as OperatorProfile)
      .filter((o) => o.onboardingComplete !== false && !(o as { disabled?: boolean }).disabled && !postMismatch({ ...post, lat: location.lat!, lng: location.lng! }, o));
    const blocked = await blockedWith(db, uid, candidates.map((o) => o.uid));
    const operators = candidates.filter((o) => !blocked.has(o.uid));

    const when = schedule.scheduleMode === "asap" ? "ASAP" : new Intl.DateTimeFormat("en-CA", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone: schedule.scheduleTimezone }).format((schedule.scheduledDate as Timestamp).toMillis());
    const title = `New job near you · ${money(offer)}`;
    const message = `${services.map((s) => SERVICE_LABELS[s]).join(", ")} in ${location.city} · ${when}`;
    const now = FieldValue.serverTimestamp();
    const batch = db.batch();
    batch.set(ref, { ...post, notifiedCount: operators.length });
    for (const o of operators.slice(0, 400))
      batch.set(db.doc(`notifications/post-${ref.id}-${o.uid}`), { uid: o.uid, type: "job-post", postId: ref.id, title, message, read: false, createdAt: now });
    const result = { postId: ref.id, notified: operators.length };
    batch.set(requestRef, result);
    await batch.commit();
    await Promise.all(operators.slice(0, 400).map((o) => sendPushToUser(o.uid, { title, body: message, data: { postId: ref.id } })));
    return NextResponse.json(result);
  } catch (error) {
    return orderFailure(error);
  }
}

function serialize(post: JobPost) {
  const ms = (v: unknown) => (v && typeof (v as Timestamp).toMillis === "function" ? (v as Timestamp).toMillis() : 0);
  return { ...post, pricingPolicy: undefined, createdAt: ms(post.createdAt), expiresAt: ms(post.expiresAt), scheduledDate: ms(post.scheduledDate) || null, claimedAt: ms(post.claimedAt) || null, cancelledAt: ms(post.cancelledAt) || null };
}
