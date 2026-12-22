import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { syncPublicProfile } from "@/lib/publicProfileServer";
import { OrderError, orderFailure, orderUser, validId } from "@/lib/workOrderServer";

/**
 * Republishes a public profile from the private user document. The apps call this after the
 * signed-in user's own profile changes; staff may also refresh someone else's (after a
 * verification decision, for example). The body never supplies profile data: the server derives
 * everything from `users/{uid}`, so nothing private or self-awarded can be published.
 */
export async function POST(request: NextRequest) {
  try {
    const caller = await orderUser(request);
    const body = await request.json().catch(() => ({}));
    const target = body?.uid === undefined ? caller : body.uid;
    if (!validId(target)) throw new OrderError("Invalid account.", 400);
    const db = getAdminDb();
    if (target !== caller) {
      const role = (await db.doc(`users/${caller}`).get()).data()?.role;
      if (!["admin", "employee"].includes(role)) throw new OrderError("You can only refresh your own profile.", 403);
    }
    const profile = await syncPublicProfile(target, db);
    return NextResponse.json({ ok: true, public: !!profile });
  } catch (error) {
    return orderFailure(error);
  }
}
