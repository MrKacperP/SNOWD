import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { OrderError, orderFailure, orderUser, validId } from "@/lib/workOrderServer";

export type PersonContact = { phone?: string; propertyPhotos?: string[] };

/** Statuses in which two people are working together, or have finished a job together. */
const SHARED_STATUSES = ["pending", "accepted", "en-route", "in-progress", "completed"];

/**
 * Contact details for people the caller has a work order with. Profiles are private, so the apps
 * ask here for a counterpart's phone number (and, for an operator, the customer's property photos)
 * instead of reading the other person's user document. Staff can see everyone's.
 */
export async function POST(request: NextRequest) {
  try {
    const caller = await orderUser(request);
    const body = await request.json().catch(() => ({}));
    const uids: string[] = Array.isArray(body?.uids) ? [...new Set(body.uids.filter(validId) as string[])].filter((id) => id !== caller).slice(0, 40) : [];
    if (!uids.length) return NextResponse.json({ contacts: {} });
    const db = getAdminDb();
    const me = (await db.doc(`users/${caller}`).get()).data();
    if (!me || me.disabled === true) throw new OrderError("Please sign in again.", 401);
    const staff = ["admin", "employee"].includes(me.role);

    // Which of the requested people share a job with the caller, and in which role.
    const related = new Map<string, "client" | "operator">();
    if (!staff) {
      const [asClient, asOperator] = await Promise.all([
        db.collection("jobs").where("clientId", "==", caller).where("status", "in", SHARED_STATUSES).select("operatorId").get(),
        db.collection("jobs").where("operatorId", "==", caller).where("status", "in", SHARED_STATUSES).select("clientId").get(),
      ]);
      asClient.docs.forEach((d) => { const id = d.get("operatorId"); if (uids.includes(id)) related.set(id, "operator"); });
      asOperator.docs.forEach((d) => { const id = d.get("clientId"); if (uids.includes(id)) related.set(id, "client"); });
    }
    const allowed = staff ? uids : uids.filter((id) => related.has(id));
    if (!allowed.length) return NextResponse.json({ contacts: {} });

    const snaps = await db.getAll(...allowed.map((id) => db.doc(`users/${id}`)));
    const contacts: Record<string, PersonContact> = {};
    for (const snap of snaps) {
      const data = snap.data();
      if (!data || data.disabled === true) continue;
      const contact: PersonContact = {};
      if (typeof data.phone === "string" && data.phone.trim()) contact.phone = data.phone.trim().slice(0, 40);
      // An operator working for this customer sees the photos of their property.
      const photos = data.propertyDetails?.photos;
      if (data.role === "client" && (staff || related.get(snap.id) === "client") && Array.isArray(photos))
        contact.propertyPhotos = photos.filter((p: unknown) => typeof p === "string" && p.startsWith("https://")).slice(0, 20);
      contacts[snap.id] = contact;
    }
    return NextResponse.json({ contacts });
  } catch (error) {
    return orderFailure(error);
  }
}
