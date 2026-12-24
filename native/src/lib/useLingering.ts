import { useEffect, useState } from "react";

export const SHEET_EXIT_MS = 200;

/** Stays true for a moment after `open` turns false, so a modal can animate out before it goes. */
export function useLingering(open: boolean, ms = SHEET_EXIT_MS) {
  const [mounted, setMounted] = useState(open);
  useEffect(() => {
    if (open) return setMounted(true);
    const t = setTimeout(() => setMounted(false), ms);
    return () => clearTimeout(t);
  }, [open, ms]);
  return open || mounted;
}
