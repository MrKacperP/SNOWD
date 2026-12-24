import { collection, doc, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { Chat, ChatMessage, Job, OperatorProfile } from "@/lib/types";
import { dateMillis } from "@/lib/workOrders";
import { db } from "./firebase";
import { fetchContacts, getPublicProfile } from "./publicProfiles";

export type Person = Partial<OperatorProfile> & { uid: string; displayName: string };

/** Firestore answers "empty" from its cache when it can't reach the server; that isn't "you have none". */
const unreachable = (snap: { empty: boolean; metadata: { fromCache: boolean } }) => snap.empty && snap.metadata.fromCache;

/** Live list of the user's chats, newest activity first. Merged per-order chats are hidden. */
export function useChats(uid?: string) {
  const [chats, setChats] = useState<Chat[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [key, setKey] = useState(0);
  useEffect(() => {
    if (!uid) return;
    return onSnapshot(
      query(collection(db, "chats"), where("participants", "array-contains", uid)),
      { includeMetadataChanges: true }, // so the "couldn’t load" note clears itself on reconnecting
      (snap) => {
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Chat).filter((c) => !c.mergedInto);
        list.sort((a, b) => dateMillis(b.lastActivityTime || b.lastMessageTime || b.createdAt) - dateMillis(a.lastActivityTime || a.lastMessageTime || a.createdAt));
        setChats(list);
        setLoading(false);
        setError(unreachable(snap) ? "Couldn’t load your conversations. Check your connection, then pull to try again." : "");
      },
      () => {
        setLoading(false);
        setError("Couldn’t load your conversations. Pull to try again.");
      },
    );
  }, [uid, key]);
  /** Starts the live listener again, for pull to refresh. */
  const reload = useCallback(() => {
    peopleCache.clear();
    setKey((k) => k + 1);
  }, []);
  return { chats, loading, error, reload };
}

/**
 * Live chat documents by id, read one by one (each is allowed for its participants). Used so every
 * job's conversation, open or closed, shows in Messages even if the chat list query can't load.
 * A chat that was merged into another is followed to the one it now lives in.
 */
export function useChatsById(ids: string[]) {
  const key = [...new Set(ids.filter(Boolean))].sort().slice(0, 60).join(",");
  const [found, setFound] = useState<Record<string, Chat>>({});
  useEffect(() => {
    if (!key) return;
    const subs = new Map<string, () => void>();
    const watch = (id: string, depth = 0) => {
      if (subs.has(id)) return;
      subs.set(
        id,
        onSnapshot(
          doc(db, "chats", id),
          (snap) => {
            if (!snap.exists()) return;
            const chat = { ...snap.data(), id: snap.id } as Chat;
            if (chat.mergedInto && depth < 2) return watch(chat.mergedInto, depth + 1);
            setFound((f) => ({ ...f, [chat.id]: chat }));
          },
          () => {},
        ),
      );
    };
    key.split(",").forEach((id) => watch(id));
    return () => subs.forEach((off) => off());
  }, [key]);
  return found;
}

/** Live list of work orders where the user is the client or the operator. */
export function useJobs(uid?: string, role?: string) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [key, setKey] = useState(0);
  useEffect(() => {
    if (!uid || !role) return;
    return onSnapshot(
      query(collection(db, "jobs"), where(role === "operator" ? "operatorId" : "clientId", "==", uid)),
      { includeMetadataChanges: true }, // so the "couldn’t load" note clears itself on reconnecting
      (snap) => {
        const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }) as Job);
        list.sort((a, b) => dateMillis(b.updatedAt || b.createdAt) - dateMillis(a.updatedAt || a.createdAt));
        setJobs(list);
        setLoading(false);
        setError(unreachable(snap) ? "Couldn’t load your orders. Check your connection, then pull to try again." : "");
      },
      () => {
        setLoading(false);
        setError("Couldn’t load your orders. Pull to try again.");
      },
    );
  }, [uid, role, key]);
  const reload = useCallback(() => {
    peopleCache.clear();
    setKey((k) => k + 1);
  }, []);
  return { jobs, loading, error, reload };
}

export function useJob(jobId?: string) {
  const [job, setJob] = useState<Job | null>(null);
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    if (!jobId) return;
    return onSnapshot(
      doc(db, "jobs", jobId),
      { includeMetadataChanges: true },
      (snap) => {
        setOffline(!snap.exists() && snap.metadata.fromCache);
        setJob(snap.exists() ? ({ ...snap.data(), id: snap.id } as Job) : null);
        setLoading(false);
      },
      () => setLoading(false),
    );
  }, [jobId]);
  return { job, loading, offline };
}

/**
 * Live messages for a chat, oldest first. `olderChatIds` are the per-order chats that were merged
 * into this one (`chat.mergedFrom`), so every message ever sent between the two people shows,
 * whether or not it was moved over.
 */
export function useMessages(chatId?: string, olderChatIds: string[] = []) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const ids = useMemo(() => [chatId, ...olderChatIds].filter(Boolean).slice(0, 30).join(","), [chatId, olderChatIds]);
  useEffect(() => {
    if (!ids) return;
    const list = ids.split(",");
    return onSnapshot(
      query(collection(db, "messages"), list.length > 1 ? where("chatId", "in", list) : where("chatId", "==", list[0]), orderBy("createdAt", "asc")),
      { includeMetadataChanges: true },
      (snap) => {
        setMessages(snap.docs.map((d) => ({ ...d.data(), id: d.id, pending: d.metadata.hasPendingWrites }) as ChatMessage));
        setLoading(false);
        setError(unreachable(snap) ? "Couldn’t load your messages. Check your connection." : "");
      },
      () => {
        setLoading(false);
        setError("Couldn’t load your messages. Go back and open this chat again.");
      },
    );
  }, [ids]);
  return { messages, loading, error };
}

export function useChat(chatId?: string) {
  const [chat, setChat] = useState<Chat | null>(null);
  useEffect(() => {
    if (!chatId) return;
    return onSnapshot(doc(db, "chats", chatId), (snap) => setChat(snap.exists() ? ({ ...snap.data(), id: snap.id } as Chat) : null), () => {});
  }, [chatId]);
  return chat;
}

const peopleCache = new Map<string, Person>();

/**
 * Public profile info (name, photo, business) for the other people in chats and orders, plus the
 * phone number of people you have work orders with. Profiles are private: this reads the
 * server-written public profile and asks the server for contact details.
 */
export function usePeople(uids: string[]) {
  const key = useMemo(() => [...new Set(uids.filter(Boolean))].sort().join(","), [uids]);
  const [people, setPeople] = useState<Record<string, Person>>({});
  useEffect(() => {
    let active = true;
    const ids = key ? key.split(",") : [];
    const missing = ids.filter((uid) => !peopleCache.has(uid));
    const contacts = fetchContacts(missing);
    Promise.all(
      ids.map(async (uid) => {
        if (peopleCache.has(uid)) return peopleCache.get(uid)!;
        const [profile, contact] = await Promise.all([getPublicProfile(uid).catch(() => undefined), contacts.then((all) => all[uid])]);
        const person = { uid, displayName: "SNOWD member", ...(profile || {}), ...(contact?.phone ? { phone: contact.phone } : {}) } as Person;
        // undefined = the load failed (offline): leave it out, so the next screen tries again.
        if (profile !== undefined) peopleCache.set(uid, person);
        return person;
      }),
    ).then((list) => {
      if (active) setPeople(Object.fromEntries(list.map((p) => [p.uid, p])));
    });
    return () => {
      active = false;
    };
  }, [key]);
  return people;
}

export const personName = (person?: Person) => person?.businessName || person?.displayName || "SNOWD member";
