import { collection, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where, type DocumentData } from "firebase/firestore";
import { useEffect, useRef } from "react";
import { derivePublicProfile, operatorFromPublic, PRESENCE, PUBLIC_PROFILES, publicProfileKey, type PublicProfile } from "@/lib/publicProfile";
import type { OperatorProfile } from "@/lib/types";
import { api } from "./api";
import { db } from "./firebase";

/**
 * Other people's `users` documents are private. The app reads what others may see from the
 * server-written `publicProfiles`, and a counterpart's phone number from /api/people/contact.
 */
export type PersonContact = { phone?: string; propertyPhotos?: string[] };

/** A public profile shaped like OperatorProfile, so the existing discovery and pricing helpers work. */
export const fromPublic = (uid: string, data: DocumentData) => operatorFromPublic({ ...(data as PublicProfile), uid });

/** The document to read for someone else's profile. */
export const publicProfileRef = (uid: string) => doc(db, PUBLIC_PROFILES, uid);

/** One person's public profile, or null if they have none. */
export async function getPublicProfile(uid: string): Promise<OperatorProfile | null> {
  const snap = await getDoc(publicProfileRef(uid));
  return snap.exists() ? fromPublic(snap.id, snap.data()) : null;
}

/** Every operator's public profile (only operator profiles can be listed). */
export async function listPublicOperators(): Promise<OperatorProfile[]> {
  const snap = await getDocs(query(collection(db, PUBLIC_PROFILES), where("role", "==", "operator")));
  return snap.docs.map((d) => fromPublic(d.id, d.data()));
}

/** Phone numbers (and, for an operator, the customer's property photos) for your work-order contacts. */
export async function fetchContacts(uids: string[]): Promise<Record<string, PersonContact>> {
  const ids = [...new Set(uids.filter(Boolean))];
  if (!ids.length) return {};
  const data = await api<{ contacts?: Record<string, PersonContact> }>("/api/people/contact", { uids: ids }).catch(() => null);
  return data?.contacts || {};
}

/** A public profile with the contact details you're allowed to see merged in (for profile screens). */
export async function getPersonWithContact(uid: string) {
  const [profile, contacts] = await Promise.all([getPublicProfile(uid), fetchContacts([uid])]);
  if (!profile) return null;
  const contact = contacts[uid] || {};
  return { ...profile, ...(contact.phone ? { phone: contact.phone } : {}) } as OperatorProfile;
}

/**
 * Keeps the signed-in user's public profile in step with their private one: whenever something
 * others can see changes (and once per app session, which also picks up changes made by staff or
 * Stripe), the server rebuilds it. The server never trusts what the app sends.
 */
export function usePublicProfileSync(uid: string | undefined, profile: Record<string, unknown> | null) {
  const synced = useRef("");
  const key = uid && profile ? `${uid}:${publicProfileKey(derivePublicProfile(uid, profile))}` : "";
  useEffect(() => {
    if (!key || key === synced.current) return;
    const timer = setTimeout(() => {
      void api("/api/public-profile/sync", {})
        .then(() => { synced.current = key; })
        .catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [key]);
}

/** "Online now" heartbeat, kept in presence/{uid} so chat partners can read it. */
export function writePresence(uid: string, online: boolean) {
  return setDoc(doc(db, PRESENCE, uid), { isOnline: online, lastSeen: serverTimestamp() }).catch(() => {});
}
