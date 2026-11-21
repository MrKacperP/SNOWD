"use client";

import { FormEvent, useState } from "react";
import { CheckCircle2, Home, Send, Shovel } from "lucide-react";
import styles from "@/app/landing.module.css";

type Role = "customer" | "shoveler";

/** Sign-up form for SNOWD's Android closed test on Google Play. */
export default function AndroidBetaSignup() {
  const [role, setRole] = useState<Role>("customer");
  const [state, setState] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setState("sending"); setError("");
    try {
      const response = await fetch("/api/android-beta", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ role, name: form.get("name"), email: form.get("email"), website: form.get("website") }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "We couldn’t save that right now.");
      setState("sent");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "We couldn’t save that right now.");
      setState("idle");
    }
  }

  if (state === "sent") return <div className={styles.feedbackCard} role="status">
    <CheckCircle2 className={styles.feedbackDone} size={44} aria-hidden="true" />
    <h3>You’re on the list.</h3>
    <p>We’ll email you a Google Play link as soon as the Android test opens. Install SNOWD from it and keep it on your phone for at least 14 days.</p>
  </div>;

  return <form id="join" className={styles.feedbackCard} onSubmit={submit} aria-labelledby="join-title">
    <h3 id="join-title">Join the Android test</h3>
    <p>Free, and it’s the full app. We only use your email to send the invite.</p>
    <div className={styles.kindSwitch} role="radiogroup" aria-label="How will you use SNOWD?">
      <button type="button" role="radio" aria-checked={role === "customer"} onClick={() => setRole("customer")}><Home size={17} aria-hidden="true" />I need snow cleared</button>
      <button type="button" role="radio" aria-checked={role === "shoveler"} onClick={() => setRole("shoveler")}><Shovel size={17} aria-hidden="true" />I clear snow</button>
    </div>
    <label>Gmail or Google account email <span>(the one on your Android phone)</span><input name="email" type="email" autoComplete="email" maxLength={200} required placeholder="you@gmail.com" /></label>
    <label>Name <span>(optional)</span><input name="name" autoComplete="name" maxLength={100} /></label>
    <input className={styles.honeypot} name="website" tabIndex={-1} autoComplete="off" aria-hidden="true" />
    {error && <p className={styles.formError} role="alert">{error}</p>}
    <button type="submit" className={styles.primary} disabled={state === "sending"}>{state === "sending" ? "Joining…" : "Get early access"}<Send size={17} aria-hidden="true" /></button>
  </form>;
}
