import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import type { BoardPost, JobPost } from "@/lib/jobPosts";
import { api, requestId } from "./api";

export type MyPost = Omit<JobPost, "createdAt" | "expiresAt" | "scheduledDate" | "claimedAt" | "cancelledAt"> & {
  createdAt: number;
  expiresAt: number;
  scheduledDate: number | null;
  claimedAt: number | null;
  cancelledAt: number | null;
};

/**
 * Keeps a server list fresh while its screen is open: on focus, every `everyMs` while the app is
 * in front, and on pull to refresh. Job posts are read through the server, so there's no live listener.
 */
function usePolled<T>(path: string, enabled: boolean, everyMs: number) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState("");
  const focused = useRef(false);
  const load = useCallback(async () => {
    if (!enabled) return;
    try {
      setData(await api<T>(path));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn’t load. Pull to try again.");
    } finally {
      setLoading(false);
    }
  }, [enabled, path]);
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      void load();
      const timer = setInterval(() => {
        if (AppState.currentState === "active") void load();
      }, everyMs);
      return () => {
        focused.current = false;
        clearInterval(timer);
      };
    }, [load, everyMs]),
  );
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active" && focused.current) void load();
    });
    return () => sub.remove();
  }, [load]);
  return { data, loading, error, reload: load, setData };
}

/** The posts last shown, so "Post again" can start the form from one by its id. */
let shown: MyPost[] = [];
export const shownPost = (id?: string) => shown.find((p) => p.id === id);

/** A homeowner's own job posts, newest first. */
export function useMyPosts(enabled: boolean) {
  const { data, ...rest } = usePolled<{ posts: MyPost[] }>("/api/job-posts", enabled, 20000);
  const posts = data?.posts;
  useEffect(() => {
    if (posts) shown = posts;
  }, [posts]);
  return { posts: posts || [], ...rest };
}

/** The operator's job board: open posts they can take, refreshed every 15 seconds like a ride feed. */
export function useBoard(enabled: boolean) {
  const { data, setData, ...rest } = usePolled<{ posts: BoardPost[]; available: boolean }>("/api/job-posts", enabled, 15000);
  /** Drops a post straight away (taken by someone else, or by you). */
  const remove = useCallback((id: string) => setData((d) => (d ? { ...d, posts: d.posts.filter((p) => p.id !== id) } : d)), [setData]);
  return { posts: data?.posts || [], available: data?.available ?? true, remove, ...rest };
}

export function acceptPost(postId: string) {
  return api<{ jobId: string; chatId: string }>("/api/job-posts/accept", { postId, requestId: requestId() });
}

/** Why an operator reports a job post; keys match /api/job-posts/report. */
export const POST_REPORT_REASONS = [
  { label: "Inappropriate or offensive content", type: "inappropriate-content" },
  { label: "Scam or fraud", type: "fraud" },
  { label: "Unsafe request", type: "safety" },
  { label: "Something else", type: "other" },
] as const;

/** Sends a job post to the review team and hides it from this operator's board. */
export function reportPost(postId: string, reason: string, details = "") {
  return api("/api/job-posts/report", { postId, action: "report", reason, details });
}

/** Blocks the homeowner behind a post: their posts disappear and neither can message the other. */
export function blockPoster(postId: string) {
  return api("/api/job-posts/report", { postId, action: "block" });
}

export function cancelPost(postId: string) {
  return api("/api/job-posts/cancel", { postId });
}

/** "4 min ago", "2 h ago". */
export function ago(ms: number, now = Date.now()) {
  const min = Math.max(0, Math.round((now - ms) / 60000));
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

export function whenLabel(post: { scheduleMode: string; scheduledAt?: number | null; scheduledDate?: number | null }) {
  const at = post.scheduledAt ?? post.scheduledDate;
  if (post.scheduleMode !== "scheduled" || !at) return "ASAP";
  const d = new Date(at);
  const today = new Date();
  const tomorrow = new Date();
  tomorrow.setDate(today.getDate() + 1);
  const day = d.toDateString() === today.toDateString() ? "Today" : d.toDateString() === tomorrow.toDateString() ? "Tomorrow" : d.toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric" });
  return `${day}, ${d.toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" })}`;
}
