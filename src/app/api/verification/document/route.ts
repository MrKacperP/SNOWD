import { NextRequest, NextResponse } from "next/server";
import { getAdminDb, getAdminStorage } from "@/lib/firebaseAdmin";
import { verificationDocumentPath } from "@/lib/verificationDocuments";
import { OrderError, orderFailure, orderUser, validId } from "@/lib/workOrderServer";

const LIFETIME_MS = 30 * 60 * 1000;

/**
 * A short-lived link to view a government ID or student transcript. Only the owner and SNOWD staff
 * may open one. Profiles store the Storage path (never a lasting download URL), and the link
 * returned here stops working after half an hour.
 */
export async function GET(request: NextRequest) {
  try {
    const caller = await orderUser(request);
    const params = request.nextUrl.searchParams;
    const uid = params.get("uid") || caller;
    const kind = params.get("kind") === "transcript" ? "transcript" : "id";
    if (!validId(uid)) throw new OrderError("Invalid account.", 400);
    const db = getAdminDb();
    if (uid !== caller) {
      const role = (await db.doc(`users/${caller}`).get()).data()?.role;
      if (!["admin", "employee"].includes(role)) throw new OrderError("Only the account owner and SNOWD staff can open this document.", 403);
    }
    const data = (await db.doc(`users/${uid}`).get()).data();
    const path = verificationDocumentPath(uid, kind, data);
    if (!path) throw new OrderError("No document has been uploaded.", 404);
    const file = getAdminStorage().bucket().file(path);
    const [[url], [metadata]] = await Promise.all([
      file.getSignedUrl({ version: "v4", action: "read", expires: Date.now() + LIFETIME_MS }),
      file.getMetadata(),
    ]);
    return NextResponse.json({ url, contentType: metadata.contentType || "", expiresAt: Date.now() + LIFETIME_MS }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return orderFailure(error);
  }
}
