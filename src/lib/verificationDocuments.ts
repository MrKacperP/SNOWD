/**
 * Government IDs and student transcripts live in private Storage folders. Profiles keep the
 * Storage path (`idPhotoPath`, `studentTranscriptPath`); older profiles kept a download URL
 * (`idPhotoUrl`, `studentTranscriptUrl`), which works for anyone who has it and must not be stored.
 */
export type VerificationKind = "id" | "transcript";

const PRIVATE_ROOTS = ["verification", "id-documents", "transcripts"];

/** The Storage object path inside a Firebase download URL, or "" if it isn't one. */
export function storagePathFromUrl(url: unknown): string {
  if (typeof url !== "string") return "";
  const match = url.match(/^https:\/\/firebasestorage\.googleapis\.com\/v0\/b\/[^/]+\/o\/([^?#]+)/);
  if (!match) return "";
  try {
    return decodeURIComponent(match[1]);
  } catch {
    return "";
  }
}

/** True when `path` is inside one of this user's private document folders. */
export function isOwnPrivatePath(uid: string, path: unknown): path is string {
  return typeof path === "string" && !path.includes("..") && PRIVATE_ROOTS.some((root) => path.startsWith(`${root}/${uid}/`));
}

type DocumentFields = { idPhotoPath?: unknown; idPhotoUrl?: unknown; studentTranscriptPath?: unknown; studentTranscriptUrl?: unknown };

/** The Storage path of someone's ID or transcript, from the new path field or a legacy URL. */
export function verificationDocumentPath(uid: string, kind: VerificationKind, data: DocumentFields | null | undefined): string {
  if (!data) return "";
  const path = kind === "id" ? data.idPhotoPath : data.studentTranscriptPath;
  if (isOwnPrivatePath(uid, path)) return path;
  const legacy = storagePathFromUrl(kind === "id" ? data.idPhotoUrl : data.studentTranscriptUrl);
  return isOwnPrivatePath(uid, legacy) ? legacy : "";
}

/** Whether an ID has been submitted (either form). */
export const hasIdDocument = (data: DocumentFields | null | undefined) => !!(data && (data.idPhotoPath || data.idPhotoUrl));
/** Whether a transcript has been submitted (either form). */
export const hasTranscript = (data: DocumentFields | null | undefined) => !!(data && (data.studentTranscriptPath || data.studentTranscriptUrl));
/** PDFs can't be previewed as images. */
export const isPdfPath = (path: string) => /\.pdf($|\?)|application%2Fpdf/i.test(path);
