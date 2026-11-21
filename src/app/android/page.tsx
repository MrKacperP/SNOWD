import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, Bell, Download, Smartphone } from "lucide-react";
import AndroidBetaSignup from "@/components/AndroidBetaSignup";
import { supportEmail } from "@/lib/mobilePolicies";
import styles from "../landing.module.css";

export const metadata: Metadata = {
  title: "SNOWD for Android: early access | SNOWD",
  description: "Get the SNOWD app on your Android phone before everyone else. Join the free Google Play test.",
};

const steps = [
  { icon: Smartphone, title: "Sign up with your Google email", text: "Use the Google account that’s signed in on your Android phone. That’s how Google Play knows to let you in." },
  { icon: Bell, title: "We email you a Google Play link", text: "When the test opens, you get a link to install SNOWD from Google Play, just like any other app." },
  { icon: Download, title: "Keep it installed for 14 days", text: "Google asks every new app to be tested for two weeks before it goes public. Use it as normal and tell us what could be better." },
];

/** Recruits testers for SNOWD's Android closed test on Google Play. */
export default function AndroidEarlyAccessPage() {
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <nav className={styles.nav} aria-label="SNOWD">
          <Link href="/" aria-label="snowd.ca home" className={styles.brand}><Image src="/logo.png" alt="" width={34} height={38} /><span>snowd<span className={styles.dot}>.ca</span></span></Link>
          <Link href="/" className={styles.secondary}><ArrowLeft size={18} aria-hidden="true" />Back to snowd.ca</Link>
        </nav>
      </header>
      <main id="main">
        <section className={styles.faq} aria-labelledby="android-title">
          <div className={styles.faqIntro}>
            <p className={styles.eyebrow}><Smartphone size={16} aria-hidden="true" />Android early access</p>
            <h2 id="android-title">SNOWD is coming<br /><span>to Android.</span></h2>
            <p>Book a shoveler or find snow clearing work from your Android phone. Join the test and get the app before it’s on Google Play for everyone.</p>
          </div>
          <div className={styles.faqBody}>
            <div className={styles.questions}>
              <div className={styles.faqGroup}>
                <h3>How the test works</h3>
                <ol className={styles.betaSteps}>
                  {steps.map(({ icon: Icon, title, text }) => <li key={title}><Icon size={22} aria-hidden="true" /><div><strong>{title}</strong><p>{text}</p></div></li>)}
                </ol>
                <p className={styles.betaNote}>Questions? Email <a href={`mailto:${supportEmail}`}>{supportEmail}</a>.</p>
              </div>
            </div>
            <div className={styles.betaForm}><AndroidBetaSignup /></div>
          </div>
        </section>
      </main>
    </div>
  );
}
