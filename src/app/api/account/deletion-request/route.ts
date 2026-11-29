import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { requireStripeUser } from "@/lib/stripeConnectAuth";
import { getAdminAuth, getAdminDb, getAdminStorage } from "@/lib/firebaseAdmin";
import { pushToAdmins } from "@/lib/adminPush";
import { DeletionError, selfServiceAccountDeletion } from "@/lib/accountDeletion";

export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const user = await requireStripeUser(req).catch(() => null);
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const record = (await getAdminDb().doc(`accountDeletionRequests/${user.uid}`).get()).data();
  return NextResponse.json({ status: record?.status || null, dueAt: record?.dueAt?.toDate().toISOString() || null, reason: record?.blocker || null }, { headers: { "Cache-Control": "no-store" } });
}

/** Deletes the account right away; only accounts with unfinished work wait for support. */
export async function POST(req: NextRequest) {
  const user = await requireStripeUser(req).catch(() => null);
  if (!user) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (Date.now() / 1000 - user.auth_time > 300) return NextResponse.json({ error: "For security, sign in again before deleting your account.", code: "recent_login_required" }, { status: 401 });
  const body = await req.json().catch(() => null);
  if (body?.confirmation !== "DELETE") return NextResponse.json({ error: "Confirm deletion to continue." }, { status: 400 });
  const bucketName = process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET;
  if (!bucketName) return NextResponse.json({ error: "Account deletion isn't available right now. Please try again later." }, { status: 503 });
  const db = getAdminDb();
  const notify = async (title: string, message: string) => {
    await db.doc(`adminNotifications/account-deletion-${user.uid}`).set({
      type: "account", title, message, uid: user.uid, actionRequired: true, read: false, priority: "high",
      meta: { path: "/admin/account-deletions", uid: user.uid }, createdAt: FieldValue.serverTimestamp(),
    });
    await pushToAdmins({ category: "accounts", title, body: `${user.email || "A user"}: ${message}`, excludeUid: user.uid }).catch(() => {});
  };
  try {
    const result = await selfServiceAccountDeletion({ db, auth: getAdminAuth(), bucket: getAdminStorage().bucket(bucketName), uid: user.uid, email: user.email || null, appleRevocationReported: body.appleRevocationReported === true });
    if (result.status === "requested") await notify("Account deletion waiting", `${result.reason} Process this request within 30 days.`);
    return NextResponse.json(result, { status: result.status === "completed" ? 200 : 202, headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    // "failed" is only recorded after sign-in was disabled; support retries the cleanup from there.
    const closed = (await db.doc(`accountDeletionRequests/${user.uid}`).get().catch(() => null))?.data()?.status === "failed";
    await notify("Account deletion failed", "Self-service cleanup didn't finish. Retry it from the admin console.").catch(() => {});
    const status = error instanceof DeletionError ? error.status : 500;
    return NextResponse.json({ error: closed ? "Your account is closed, but some data is still being removed. Support will finish it within 30 days." : "Your account couldn't be deleted right now. Please try again.", closed }, { status });
  }
}
