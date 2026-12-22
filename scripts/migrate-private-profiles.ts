/**
 * One-off security migration for private profiles. DRY RUN by default: it only prints what it
 * would change. Run it BEFORE deploying the new firestore.rules / storage.rules (see SECURITY-FIX.md).
 *
 *   npx tsx scripts/migrate-private-profiles.ts                 # dry run, prints a report
 *   npx tsx scripts/migrate-private-profiles.ts --apply         # writes the changes below
 *   npx tsx scripts/migrate-private-profiles.ts --apply --revoke-document-tokens
 *
 * For every account it:
 *  1. Replaces the ID / transcript download URLs (idPhotoUrl, studentTranscriptUrl) with private
 *     Storage paths (idPhotoPath, studentTranscriptPath). URLs it can't map are reported, not deleted.
 *  2. Recounts the server-owned track record: rating and reviewCount from the reviews, completedJobs
 *     from completed jobs, and removes the self-written legacy totalJobsCompleted.
 *  3. Writes publicProfiles/{uid} from the private profile (same code as the live server), and
 *     removes public profiles of accounts that no longer have one.
 * It also lists reviews that don't match a completed job they belong to, for a person to check.
 *
 * --revoke-document-tokens removes the Firebase download tokens from every file under
 * verification/, id-documents/ and transcripts/, so any harvested ID or transcript link stops
 * working. Files are not deleted. Do this right after the rules deploy.
 *
 * Safe to re-run (idempotent). Needs Admin credentials in .env.local (FIREBASE_SERVICE_ACCOUNT_JSON
 * and NEXT_PUBLIC_FIREBASE_* values), like the other scripts in this folder.
 */
import { config } from "dotenv";
config({ path: ".env.local", quiet: true });
import { FieldValue, type DocumentData } from "firebase-admin/firestore";
import { getAdminDb, getAdminStorage } from "../src/lib/firebaseAdmin";
import { derivePublicProfile, PUBLIC_PROFILES, publicProfileKey } from "../src/lib/publicProfile";
import { isOwnPrivatePath, storagePathFromUrl } from "../src/lib/verificationDocuments";

const apply = process.argv.includes("--apply");
const revokeTokens = process.argv.includes("--revoke-document-tokens");
const DOCUMENT_ROOTS = ["verification/", "id-documents/", "transcripts/"];

function ratingFrom(reviews: DocumentData[], uid: string) {
  const values = reviews
    .filter((r) => r.revieweeId === uid || (!r.revieweeId && r.operatorId === uid && r.reviewerRole !== "operator"))
    .map((r) => Number(r.rating) || 0)
    .filter((v) => v >= 1 && v <= 5);
  return { rating: values.length ? Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10 : 0, reviewCount: values.length };
}

async function main() {
  const db = getAdminDb();
  console.log(apply ? "APPLYING changes." : "Dry run: nothing will be written. Add --apply to write.");
  const [users, publics, reviews, completed] = await Promise.all([
    db.collection("users").get(),
    db.collection(PUBLIC_PROFILES).get(),
    db.collection("reviews").get(),
    db.collection("jobs").where("status", "==", "completed").select("operatorId", "clientId").get(),
  ]);
  const reviewData = reviews.docs.map((d) => ({ id: d.id, ...d.data() }) as DocumentData & { id: string });
  const completedByOperator = new Map<string, number>();
  const completedJobs = new Map(completed.docs.map((d) => [d.id, d.data()]));
  completed.docs.forEach((d) => {
    const id = d.get("operatorId");
    if (typeof id === "string") completedByOperator.set(id, (completedByOperator.get(id) || 0) + 1);
  });

  const stats = { users: users.size, urlsMoved: 0, urlsUnmapped: 0, recordFixed: 0, publicWritten: 0, publicRemoved: 0, suspiciousReviews: 0 };
  let batch = db.batch();
  let pending = 0;
  const flush = async (force = false) => {
    if (!apply || (!force && pending < 400) || !pending) return;
    await batch.commit();
    batch = db.batch();
    pending = 0;
  };

  for (const snap of users.docs) {
    const uid = snap.id;
    const data = snap.data();
    const update: Record<string, unknown> = {};

    for (const [urlField, pathField] of [["idPhotoUrl", "idPhotoPath"], ["studentTranscriptUrl", "studentTranscriptPath"]] as const) {
      if (!data[urlField]) continue;
      const path = isOwnPrivatePath(uid, data[pathField]) ? data[pathField] : storagePathFromUrl(data[urlField]);
      if (isOwnPrivatePath(uid, path)) {
        update[pathField] = path;
        update[urlField] = FieldValue.delete();
        stats.urlsMoved++;
      } else {
        stats.urlsUnmapped++;
        console.warn(`  ${uid}: ${urlField} is not a file in this account's private folder; left in place for review.`);
      }
    }

    if (data.role === "operator" || data.role === "client") {
      const record = ratingFrom(reviewData, uid);
      if (data.rating !== record.rating || (data.reviewCount ?? 0) !== record.reviewCount) Object.assign(update, record);
      if (data.role === "operator") {
        const count = completedByOperator.get(uid) || 0;
        if ((data.completedJobs ?? 0) !== count) update.completedJobs = count;
      }
      if ("totalJobsCompleted" in data) update.totalJobsCompleted = FieldValue.delete();
      if (["rating", "reviewCount", "completedJobs", "totalJobsCompleted"].some((k) => k in update)) {
        stats.recordFixed++;
        console.log(`  ${uid}: track record rating ${data.rating ?? 0}→${update.rating ?? data.rating ?? 0}, reviews ${data.reviewCount ?? 0}→${update.reviewCount ?? data.reviewCount ?? 0}, jobs ${data.completedJobs ?? data.totalJobsCompleted ?? 0}→${update.completedJobs ?? data.completedJobs ?? 0}`);
      }
    }

    if (Object.keys(update).length) {
      batch.update(snap.ref, update);
      pending++;
    }

    // The public profile, from the profile as it will be after this update.
    const after = { ...data };
    for (const [k, v] of Object.entries(update)) if (v instanceof FieldValue) delete after[k]; else after[k] = v;
    const next = derivePublicProfile(uid, after);
    const current = publics.docs.find((d) => d.id === uid)?.data();
    if (next && (!current || publicProfileKey(current as never) !== publicProfileKey(next))) {
      batch.set(db.doc(`${PUBLIC_PROFILES}/${uid}`), next);
      pending++;
      stats.publicWritten++;
    } else if (!next && current) {
      batch.delete(db.doc(`${PUBLIC_PROFILES}/${uid}`));
      pending++;
      stats.publicRemoved++;
    }
    await flush();
  }

  // Public profiles left behind by deleted accounts.
  const userIds = new Set(users.docs.map((d) => d.id));
  for (const pub of publics.docs) {
    if (userIds.has(pub.id)) continue;
    batch.delete(pub.ref);
    pending++;
    stats.publicRemoved++;
    await flush();
  }
  await flush(true);

  // Reviews written straight to Firestore (bypassing the server) may be forged. Report, don't delete.
  for (const r of reviewData) {
    const job = typeof r.jobId === "string" ? completedJobs.get(r.jobId) : undefined;
    const author = r.reviewerId;
    const valid = job && (author === job.clientId || author === job.operatorId) && r.id === `${r.jobId}_${author}`;
    if (!valid) {
      stats.suspiciousReviews++;
      console.warn(`  review ${r.id}: not tied to a completed job its author worked on (jobId ${r.jobId ?? "none"}, reviewer ${author ?? "none"}). Check it in the console.`);
    }
  }

  if (revokeTokens) {
    const bucket = getAdminStorage().bucket();
    let revoked = 0;
    for (const prefix of DOCUMENT_ROOTS) {
      const [files] = await bucket.getFiles({ prefix });
      for (const file of files) {
        if (!file.metadata.metadata?.firebaseStorageDownloadTokens) continue;
        revoked++;
        if (apply) await file.setMetadata({ metadata: { firebaseStorageDownloadTokens: null } });
      }
    }
    console.log(`${apply ? "Revoked" : "Would revoke"} download tokens on ${revoked} private document file(s).`);
  }

  console.log(JSON.stringify(stats, null, 2));
  if (!apply) console.log("Dry run finished. Re-run with --apply to write these changes.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
