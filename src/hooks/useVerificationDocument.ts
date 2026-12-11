"use client";
import { useEffect, useState } from "react";
import { stripeConnectFetch } from "@/lib/stripeConnectClient";
import type { VerificationKind } from "@/lib/verificationDocuments";

export type DocumentLink = { url: string; contentType: string };

/**
 * A ten-minute link to view a government ID or transcript. Profiles keep only the private Storage
 * path; the owner and staff ask the server for a signed link when they want to look at the file.
 * `version` lets a page refetch after a new upload.
 */
export function useVerificationDocument(kind: VerificationKind, { uid, enabled = true, version = "" }: { uid?: string; enabled?: boolean; version?: unknown } = {}) {
  const [link, setLink] = useState<DocumentLink | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    const query = new URLSearchParams({ kind, ...(uid ? { uid } : {}) });
    stripeConnectFetch(`/api/verification/document?${query}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (active) setLink(data?.url ? { url: data.url, contentType: data.contentType || "" } : null); })
      .catch(() => { if (active) setLink(null); });
    return () => { active = false; };
  }, [kind, uid, enabled, version]);
  return enabled ? link : null;
}
