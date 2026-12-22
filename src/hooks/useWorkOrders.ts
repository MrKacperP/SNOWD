"use client";
import { useEffect, useState } from "react";
import {
  collection,
  onSnapshot,
  query,
  where,
} from "firebase/firestore";
import { fetchContacts, getPublicProfile } from "@/lib/people";
import { db } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { Job, UserProfile, OperatorProfile } from "@/lib/types";
export function useWorkOrders() {
  const { user, profile } = useAuth();
  const [jobs, setJobs] = useState<Job[]>([]),
    [names, setNames] = useState<Record<string, string>>({});
  const [people, setPeople] = useState<Record<string, OperatorProfile>>({});
  const [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  // Depend on primitives: the profile object is replaced by every presence heartbeat, and
  // restarting this listener bills a read for each job again.
  const uid = user?.uid, role = profile?.role;
  useEffect(() => {
    if (!uid || !role) return;
    return onSnapshot(
      query(
        collection(db, "jobs"),
        where(
          role === "operator" ? "operatorId" : "clientId",
          "==",
          uid,
        ),
      ),
      (snap) => {
        setJobs(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Job));
        setLoading(false);
        setError("");
      },
      () => {
        setError(
          "Could not load work orders. Check your connection and reload.",
        );
        setLoading(false);
      },
    );
  }, [uid, role]);
  useEffect(() => {
    let active = true;
    const ids = [
      ...new Set(
        jobs.map((j) =>
          profile?.role === "operator" ? j.clientId : j.operatorId,
        ),
      ),
    ];
    // Other people's profiles are private: names and photos come from their public profile, and
    // phone numbers only for people this account has work orders with.
    const contacts = fetchContacts(ids);
    void Promise.all(
      ids.map(async (id) => {
        try {
          const [profile, contact] = await Promise.all([getPublicProfile(id), contacts.then((all) => all[id])]);
          const data = (profile ? { ...profile, ...(contact?.phone ? { phone: contact.phone } : {}) } : undefined) as (UserProfile & OperatorProfile) | undefined;
          return [
            id,
            data?.businessName || data?.displayName || "Company / customer",
            { ...data, uid: id } as OperatorProfile,
          ] as const;
        } catch {
          return [id, "Company / customer"] as const;
        }
      }),
    ).then((entries) => {
      if (active) {
        setNames(Object.fromEntries(entries.map(([id, name]) => [id, name])));
        setPeople(Object.fromEntries(entries.filter(entry => entry[2]).map(entry => [entry[0], entry[2]!])));
      }
    });
    return () => {
      active = false;
    };
  }, [jobs, profile?.role]);
  return {
    jobs,
    names,
    people,
    loading,
    error,
    uid: user?.uid || "",
    isOperator: profile?.role === "operator",
  };
}
