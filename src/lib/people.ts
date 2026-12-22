import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { operatorFromPublic, PRESENCE, PUBLIC_PROFILES, publicProfileKey, derivePublicProfile, type PublicProfile } from "@/lib/publicProfile";
import { stripeConnectFetch } from "@/lib/stripeConnectClient";
import type { OperatorProfile, UserProfile } from "@/lib/types";

/**
 * The website's view of other people. Their `users` documents are private, so names, photos and
 * operator details come from the server-maintained `publicProfiles`, and a counterpart's phone
 * number (plus a customer's property photos, for their operator) from /api/people/contact.
 */
export type PersonContact = { phone?: string; propertyPhotos?: string[] };

const asProfile = (profile: PublicProfile) => operatorFromPublic(profile) as unknown as UserProfile & OperatorProfile;

/** One person's public profile, shaped like the profile types the pages already use. */
export async function getPublicProfile(uid: string): Promise<(UserProfile & OperatorProfile) | null> {
  const snap = await getDoc(doc(db, PUBLIC_PROFILES, uid));
  return snap.exists() ? asProfile({ ...(snap.data() as PublicProfile), uid: snap.id }) : null;
}

/** Every operator's public profile (the rules only allow listing operators). */
export async function listPublicOperators(): Promise<OperatorProfile[]> {
  const snap = await getDocs(query(collection(db, PUBLIC_PROFILES), where("role", "==", "operator")));
  return snap.docs.map((d) => asProfile({ ...(d.data() as PublicProfile), uid: d.id }));
}

/** Phone numbers (and property photos) for people the signed-in user has work orders with. */
export async function fetchContacts(uids: string[]): Promise<Record<string, PersonContact>> {
  const ids = [...new Set(uids.filter(Boolean))];
  if (!ids.length) return {};
  try {
    const response = await stripeConnectFetch("/api/people/contact", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ uids: ids }) });
    if (!response.ok) return {};
    return ((await response.json()).contacts || {}) as Record<string, PersonContact>;
  } catch {
    return {};
  }
}

/** A public profile with the contact details the caller is allowed to see merged in. */
export async function getPersonWithContact(uid: string): Promise<(UserProfile & OperatorProfile & { propertyDetails?: { photos?: string[] } }) | null> {
  const [profile, contacts] = await Promise.all([getPublicProfile(uid), fetchContacts([uid])]);
  if (!profile) return null;
  const contact = contacts[uid] || {};
  return { ...profile, ...(contact.phone ? { phone: contact.phone } : {}), ...(contact.propertyPhotos ? { propertyDetails: { photos: contact.propertyPhotos } } : {}) } as never;
}

let lastSynced = "";
let pending: ReturnType<typeof setTimeout> | undefined;

/**
 * Asks the server to republish the signed-in user's public profile when something others can see
 * has changed (and once per session, which also catches changes made by staff or Stripe).
 */
export function syncOwnPublicProfile(uid: string, profile: Record<string, unknown> | null) {
  if (!uid || !profile) return;
  const key = `${uid}:${publicProfileKey(derivePublicProfile(uid, profile))}`;
  if (key === lastSynced) return;
  clearTimeout(pending);
  pending = setTimeout(() => {
    void stripeConnectFetch("/api/public-profile/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })
      .then((response) => { if (response.ok) lastSynced = key; })
      .catch(() => {});
  }, 1500);
}

/** "Online now" heartbeat, kept in presence/{uid} so others can read it. */
export function writePresence(uid: string, online: boolean) {
  return setDoc(doc(db, PRESENCE, uid), { isOnline: online, lastSeen: serverTimestamp() }).catch(() => {});
}
