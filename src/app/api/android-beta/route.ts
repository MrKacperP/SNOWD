import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { pushToAdmins } from "@/lib/adminPush";
import { getAdminDb } from "@/lib/firebaseAdmin";
import { supportEmail } from "@/lib/mobilePolicies";

const HOUR = 60 * 60 * 1000;
const LIMIT_PER_HOUR = 5;
const roles = ["customer", "shoveler"] as const;

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

/**
 * Sign-ups for the Android closed test on Google Play. Testers join with the Google account on their
 * phone, so the email is the one Play Console's tester list needs. Public (no sign-in), so validate hard
 * and rate limit per hashed IP. One document per email: signing up twice just updates it.
 */
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  if (text(body.website, 200)) return NextResponse.json({ ok: true });
  const email = text(body.email, 200).toLowerCase();
  const name = text(body.name, 100);
  const role = roles.includes(body.role) ? body.role as typeof roles[number] : null;
  if (!/^[^\s@/]+@[^\s@/]+\.[^\s@/]{2,}$/.test(email)) return NextResponse.json({ error: "Enter the email of the Google account on your Android phone." }, { status: 400 });

  const ip = (req.headers.get("x-forwarded-for")?.split(",")[0] || req.headers.get("x-real-ip") || "unknown").trim();
  const ipHash = createHash("sha256").update(`snowd-android-beta:${ip}`).digest("hex").slice(0, 40);
  try {
    const db = getAdminDb();
    const isNew = await db.runTransaction(async tx => {
      const limitRef = db.doc(`androidBetaLimits/${ipHash}`);
      const testerRef = db.doc(`androidBetaTesters/${email}`);
      const now = Date.now();
      const [limit, existing] = await Promise.all([tx.get(limitRef), tx.get(testerRef)]);
      const recent = limit.exists && limit.data()!.windowStart > now - HOUR ? limit.data()!.count : 0;
      if (recent >= LIMIT_PER_HOUR) throw new Error("rate-limited");
      tx.set(limitRef, { windowStart: recent ? limit.data()!.windowStart : now, count: recent + 1 });
      tx.set(testerRef, {
        email, name: name || null, role, updatedAt: now,
        ...(existing.exists ? {} : { createdAt: now, status: "new" }),
      }, { merge: true });
      return !existing.exists;
    });
    if (isNew) await pushToAdmins({ category: "accounts", title: "Android tester sign-up", body: `${name || email}${role ? ` (${role})` : ""} wants to test SNOWD on Android.` });
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (error instanceof Error && error.message === "rate-limited") return NextResponse.json({ error: `You’ve sent a few already. Please try again in an hour or email ${supportEmail}.` }, { status: 429 });
    console.error("Android beta sign-up failed", error);
    return NextResponse.json({ error: `We couldn’t save that right now. Please email ${supportEmail}.` }, { status: 500 });
  }
}
