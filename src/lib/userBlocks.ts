import type { Firestore } from "firebase-admin/firestore";

/**
 * Which of `others` have a block with `uid` in either direction (`userBlocks/{a}/users/{b}`, the
 * same records chats and profiles write). Used server-side wherever one person's content reaches
 * another without a chat, such as job posts.
 */
export async function blockedWith(db: Firestore, uid: string, others: string[]): Promise<Set<string>> {
  const ids = [...new Set(others.filter((id) => id && id !== uid))];
  if (!ids.length) return new Set();
  const refs = ids.flatMap((id) => [db.doc(`userBlocks/${uid}/users/${id}`), db.doc(`userBlocks/${id}/users/${uid}`)]);
  const snaps = await db.getAll(...refs);
  const blocked = new Set<string>();
  snaps.forEach((snap, i) => { if (snap.exists) blocked.add(ids[Math.floor(i / 2)]); });
  return blocked;
}
