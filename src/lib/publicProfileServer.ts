import type { Firestore } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { derivePublicProfile, PRESENCE, PUBLIC_PROFILES, publicProfileKey, type PublicProfile } from "@/lib/publicProfile";

/**
 * Rebuilds `publicProfiles/{uid}` from the private `users/{uid}` document (Admin SDK only).
 * Removes the public profile when the account has none (deleted, disabled or staff).
 * Writes only when something visible changed. Returns the profile that is now public.
 */
export async function syncPublicProfile(uid: string, db: Firestore = getAdminDb()): Promise<PublicProfile | null> {
  const [privateSnap, publicSnap] = await Promise.all([db.doc(`users/${uid}`).get(), db.doc(`${PUBLIC_PROFILES}/${uid}`).get()]);
  const next = derivePublicProfile(uid, privateSnap.exists ? privateSnap.data() : null);
  if (!next) {
    if (publicSnap.exists) await db.doc(`${PUBLIC_PROFILES}/${uid}`).delete();
    return null;
  }
  const current = publicSnap.exists ? (publicSnap.data() as PublicProfile) : null;
  if (!current || publicProfileKey(current) !== publicProfileKey(next)) await db.doc(`${PUBLIC_PROFILES}/${uid}`).set(next);
  return next;
}

/** Best-effort sync for server routes: a failure must not undo the action that triggered it. */
export async function syncPublicProfileQuietly(uid: string | null | undefined, db?: Firestore) {
  if (!uid) return;
  try {
    await syncPublicProfile(uid, db);
  } catch (error) {
    console.error("Public profile sync failed", uid, error);
  }
}

/** Removes everything other people could see about an account (on deletion). */
export async function removePublicProfile(uid: string, db: Firestore = getAdminDb()) {
  await Promise.all([db.doc(`${PUBLIC_PROFILES}/${uid}`).delete(), db.doc(`${PRESENCE}/${uid}`).delete()]);
}

/**
 * Counts an operator's completed jobs on the server and stores the count on their private profile
 * (then republishes it). People can't write this number themselves.
 */
export async function recomputeCompletedJobs(operatorId: string, db: Firestore = getAdminDb()) {
  const ref = db.doc(`users/${operatorId}`);
  const [count, snap] = await Promise.all([
    db.collection("jobs").where("operatorId", "==", operatorId).where("status", "==", "completed").count().get(),
    ref.get(),
  ]);
  if (!snap.exists) return 0;
  const completedJobs = count.data().count;
  if (snap.data()?.completedJobs !== completedJobs) await ref.update({ completedJobs });
  await syncPublicProfile(operatorId, db);
  return completedJobs;
}

/**
 * Average of every review about this person (the same set their public profile lists), stored on
 * their private profile and republished. Ratings are server-owned: nobody can write them directly.
 */
export async function recomputeRating(uid: string, db: Firestore = getAdminDb()) {
  const [about, legacy] = await Promise.all([
    db.collection("reviews").where("revieweeId", "==", uid).get(),
    db.collection("reviews").where("operatorId", "==", uid).get(),
  ]);
  const ratings = new Map<string, number>();
  about.docs.forEach((d) => ratings.set(d.id, Number(d.data().rating) || 0));
  // Older reviews have no revieweeId; keep the ones customers wrote about the shoveler.
  legacy.docs.forEach((d) => {
    const r = d.data();
    if (!r.revieweeId && r.reviewerRole !== "operator") ratings.set(d.id, Number(r.rating) || 0);
  });
  const values = [...ratings.values()].filter((v) => v >= 1 && v <= 5);
  const average = values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : 0;
  const ref = db.doc(`users/${uid}`);
  if ((await ref.get()).exists) await ref.update({ rating: average, reviewCount: values.length });
  await syncPublicProfileQuietly(uid, db);
  return { rating: average, reviewCount: values.length };
}
