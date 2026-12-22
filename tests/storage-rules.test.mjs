import { test } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { deleteObject, getBytes, listAll, ref, uploadBytes } from 'firebase/storage';

// Storage rules read jobs/, chats/ and users/ from Firestore, so both emulators must run
// (npm run test:rules style: firebase emulators:exec --only firestore,storage).
const running = process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_STORAGE_EMULATOR_HOST;
const bytes = (n = 16) => new Uint8Array(n);
const jpeg = { contentType: 'image/jpeg' };

async function setup() {
  const [fsHost, fsPort] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const [stHost, stPort] = process.env.FIREBASE_STORAGE_EMULATOR_HOST.split(':');
  // Cross-service rules look Firestore up under the emulator's project, so use the same id.
  const env = await initializeTestEnvironment({
    projectId: process.env.GCLOUD_PROJECT || 'demo-snowd-audit',
    firestore: { host: fsHost, port: Number(fsPort), rules: fs.readFileSync('firestore.rules', 'utf8') },
    storage: { host: stHost, port: Number(stPort), rules: fs.readFileSync('storage.rules', 'utf8') },
  });
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const [uid, role] of [['client', 'client'], ['operator', 'operator'], ['other', 'operator'], ['staff', 'employee']])
      await setDoc(doc(db, `users/${uid}`), { role });
    await setDoc(doc(db, 'jobs/active'), { clientId: 'client', operatorId: 'operator', status: 'in-progress' });
    await setDoc(doc(db, 'jobs/done'), { clientId: 'client', operatorId: 'operator', status: 'completed' });
    await setDoc(doc(db, 'chats/pair'), { participants: ['client', 'operator'] });
    const storage = context.storage();
    await uploadBytes(ref(storage, 'completion-photos/done/proof.jpg'), bytes(), jpeg);
    await uploadBytes(ref(storage, 'chat-photos/pair/client/a.jpg'), bytes(), jpeg);
    await uploadBytes(ref(storage, 'chat-photos/client/legacy.jpg'), bytes(), jpeg);
    await uploadBytes(ref(storage, 'verification/client/id-photo.jpg'), bytes(), jpeg);
    await uploadBytes(ref(storage, 'property-photos/client/front.jpg'), bytes(), jpeg);
  });
  const as = uid => env.authenticatedContext(uid).storage();
  return { env, client: as('client'), operator: as('operator'), other: as('other'), staff: as('staff'), anon: env.unauthenticatedContext().storage() };
}

test('completion photos: only the assigned operator, only while in progress, never replaced', { skip: !running }, async () => {
  const { env, client, operator, other, staff, anon } = await setup();
  try {
    await assertSucceeds(uploadBytes(ref(operator, 'completion-photos/active/p1.jpg'), bytes(), jpeg));
    await assertFails(uploadBytes(ref(other, 'completion-photos/active/p2.jpg'), bytes(), jpeg));
    await assertFails(uploadBytes(ref(client, 'completion-photos/active/p3.jpg'), bytes(), jpeg));
    // Wrong state: the job is already completed.
    await assertFails(uploadBytes(ref(operator, 'completion-photos/done/p4.jpg'), bytes(), jpeg));
    // Not an image, an SVG, or too large.
    await assertFails(uploadBytes(ref(operator, 'completion-photos/active/p5.html'), bytes(), { contentType: 'text/html' }));
    await assertFails(uploadBytes(ref(operator, 'completion-photos/active/p6.svg'), bytes(), { contentType: 'image/svg+xml' }));
    await assertFails(uploadBytes(ref(operator, 'completion-photos/active/p7.jpg'), bytes(26 * 1024 * 1024), jpeg));
    // Nobody replaces or deletes proof, not even the operator who took it.
    await assertFails(uploadBytes(ref(operator, 'completion-photos/active/p1.jpg'), bytes(32), jpeg));
    await assertFails(uploadBytes(ref(other, 'completion-photos/done/proof.jpg'), bytes(32), jpeg));
    await assertFails(deleteObject(ref(other, 'completion-photos/done/proof.jpg')));
    await assertFails(deleteObject(ref(operator, 'completion-photos/done/proof.jpg')));
    // Readable by the job's two people and staff only.
    await assertSucceeds(getBytes(ref(client, 'completion-photos/done/proof.jpg')));
    await assertSucceeds(getBytes(ref(operator, 'completion-photos/done/proof.jpg')));
    await assertSucceeds(getBytes(ref(staff, 'completion-photos/done/proof.jpg')));
    await assertFails(getBytes(ref(other, 'completion-photos/done/proof.jpg')));
    await assertFails(getBytes(ref(anon, 'completion-photos/done/proof.jpg')));
    await assertFails(listAll(ref(other, 'completion-photos/done')));
  } finally {
    await env.cleanup();
  }
});

test('chat media: only the chat participants can open or add files', { skip: !running }, async () => {
  const { env, client, operator, other, staff } = await setup();
  try {
    await assertSucceeds(getBytes(ref(client, 'chat-photos/pair/client/a.jpg')));
    await assertSucceeds(getBytes(ref(operator, 'chat-photos/pair/client/a.jpg')));
    await assertSucceeds(getBytes(ref(staff, 'chat-photos/pair/client/a.jpg')));
    await assertFails(getBytes(ref(other, 'chat-photos/pair/client/a.jpg')));
    await assertFails(listAll(ref(other, 'chat-photos/pair/client')));
    await assertSucceeds(uploadBytes(ref(operator, 'chat-photos/pair/operator/b.jpg'), bytes(), jpeg));
    await assertSucceeds(uploadBytes(ref(operator, 'chat-voice/pair/operator/v.m4a'), bytes(), { contentType: 'audio/mp4' }));
    await assertSucceeds(uploadBytes(ref(client, 'chat-files/pair/client/f.pdf'), bytes(), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(client, 'chat-files/pair/client/x.html'), bytes(), { contentType: 'text/html' }));
    await assertFails(uploadBytes(ref(client, 'chat-voice/pair/client/v.jpg'), bytes(), jpeg));
    // A sent attachment can't be swapped for something else afterwards.
    await assertFails(uploadBytes(ref(client, 'chat-photos/pair/client/a.jpg'), bytes(64), jpeg));
    // Outsiders can't post into the chat, and nobody posts as someone else.
    await assertFails(uploadBytes(ref(other, 'chat-photos/pair/other/c.jpg'), bytes(), jpeg));
    await assertFails(uploadBytes(ref(client, 'chat-photos/pair/operator/d.jpg'), bytes(), jpeg));
    // Support chats belong to one person.
    await assertSucceeds(uploadBytes(ref(client, 'chat-photos/support_client/client/s.jpg'), bytes(), jpeg));
    await assertSucceeds(getBytes(ref(staff, 'chat-photos/support_client/client/s.jpg')));
    await assertFails(getBytes(ref(other, 'chat-photos/support_client/client/s.jpg')));
    await assertFails(uploadBytes(ref(other, 'chat-photos/support_client/other/s.jpg'), bytes(), jpeg));
    // Files from older app versions: sender and staff only, no listing.
    await assertSucceeds(getBytes(ref(client, 'chat-photos/client/legacy.jpg')));
    await assertSucceeds(getBytes(ref(staff, 'chat-photos/client/legacy.jpg')));
    await assertFails(getBytes(ref(other, 'chat-photos/client/legacy.jpg')));
    await assertFails(listAll(ref(other, 'chat-photos/client')));
    await assertSucceeds(uploadBytes(ref(client, 'chat-photos/client/new.jpg'), bytes(), jpeg));
    await assertFails(uploadBytes(ref(client, 'chat-photos/client/new.html'), bytes(), { contentType: 'text/html' }));
  } finally {
    await env.cleanup();
  }
});

test('ID documents and property photos are private to the owner and staff', { skip: !running }, async () => {
  const { env, client, operator, other, staff } = await setup();
  try {
    await assertSucceeds(getBytes(ref(client, 'verification/client/id-photo.jpg')));
    await assertSucceeds(getBytes(ref(staff, 'verification/client/id-photo.jpg')));
    await assertFails(getBytes(ref(operator, 'verification/client/id-photo.jpg')));
    await assertFails(listAll(ref(client, 'verification/client')));
    await assertSucceeds(uploadBytes(ref(client, 'verification/client/transcript.pdf'), bytes(), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(client, 'verification/client/x.html'), bytes(), { contentType: 'text/html' }));
    await assertFails(uploadBytes(ref(client, 'verification/client/big.jpg'), bytes(21 * 1024 * 1024), jpeg));
    await assertFails(uploadBytes(ref(other, 'verification/client/id-photo.jpg'), bytes(), jpeg));
    await assertFails(getBytes(ref(other, 'property-photos/client/front.jpg')));
    await assertSucceeds(getBytes(ref(client, 'property-photos/client/front.jpg')));
    await assertFails(uploadBytes(ref(client, 'avatars/client/a.svg'), bytes(), { contentType: 'image/svg+xml' }));
    await assertSucceeds(uploadBytes(ref(client, 'avatars/client/a.jpg'), bytes(), jpeg));
  } finally {
    await env.cleanup();
  }
});
