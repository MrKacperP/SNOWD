"use client";
import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/context/AuthContext";
import { supportEmail } from "@/lib/mobilePolicies";
import { isNativeApp, nativePlatform, revokeNativeAppleForDeletion } from "@/lib/native";

export default function DeleteAccountPage() {
  const { user, signOut } = useAuth();
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false), [submitted, setSubmitted] = useState(""), [deleted, setDeleted] = useState(""), [error, setError] = useState("");
  const [recentLogin, setRecentLogin] = useState(false);
  const submit = async () => {
    if (!user || busy) return;
    setBusy(true); setError("");
    try {
      let appleRevocationReported = false;
      if (isNativeApp() && nativePlatform() === "ios" && user.providerData.some(provider => provider.providerId === "apple.com")) {
        await revokeNativeAppleForDeletion(); appleRevocationReported = true;
      }
      const response = await fetch("/api/account/deletion-request", { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken(true)}` }, body: JSON.stringify({ confirmation, appleRevocationReported }) });
      const data = await response.json();
      if (!response.ok) {
        if (data.closed) { setDeleted(data.error); await signOut().catch(() => {}); return; }
        setRecentLogin(data.code === "recent_login_required"); throw new Error(data.error || "Your account couldn't be deleted. Please try again.");
      }
      if (data.status === "completed") { setDeleted("Your SNOWD account and personal data have been deleted."); await signOut().catch(() => {}); return; }
      setSubmitted(data.reason || "Your account can't be deleted until open work is settled.");
    } catch (e) { setError(e instanceof Error ? e.message : "Check your connection and try again."); }
    finally { setBusy(false); }
  };
  return <main className="native-page"><div className="native-content">
    <header className="native-header"><Link href="/mobile/settings">← App & privacy</Link></header><h1>Delete account & data</h1>
    {deleted ? <section className="native-card" role="status"><h2>Account deleted</h2><p>{deleted}</p><Link href="/">Go to snowd.ca</Link></section> : submitted ? <section className="native-card" role="status"><h2>Deletion requested</h2><p>{submitted} This happens within 30 days, and support will contact you if anything else needs to be kept. You can keep using your account until then.</p><Link href="/mobile/settings">Return to app settings</Link></section> : <>
      <p>This permanently deletes your SNOWD login, profile, messages you sent, reviews you wrote and your uploads, right away.</p>
      <p>Records of finished jobs and payments are kept for accounting and tax purposes. If you have a job, payment or claim that isn’t finished, your account is deleted once it’s settled.</p>
      <p>This can’t be undone. Deleting your account doesn’t cancel or refund a job by itself.</p>
      {!user ? <Link className="native-primary" href="/login?redirect=%2Faccount%2Fdelete">Sign in to request deletion</Link> : <form onSubmit={e => { e.preventDefault(); void submit(); }}>
        <label className="block mt-6 font-semibold" htmlFor="delete-confirm">Type DELETE to confirm</label><input id="delete-confirm" autoComplete="off" value={confirmation} onChange={e => setConfirmation(e.target.value)} className="mt-2 w-full rounded-xl border bg-white p-4"/>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {recentLogin && <button type="button" className="native-secondary" onClick={async () => { await signOut(); location.assign("/login?redirect=%2Faccount%2Fdelete"); }}>Sign in again securely</button>}
        <button className="native-primary" disabled={busy || confirmation !== "DELETE"}>{busy ? "Deleting…" : "Delete my account"}</button>
      </form>}
      <Link className="native-secondary" href="/mobile/settings">Keep my account</Link>
    </>}
    <p className="text-sm">Can’t access your account? <a className="underline" href={`mailto:${supportEmail}`}>Contact support</a> for help verifying your identity.</p>
  </div></main>;
}
