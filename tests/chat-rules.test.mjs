import { test } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { deleteDoc, deleteField, doc, setDoc, updateDoc } from 'firebase/firestore';

test('people can only write chat, support and report records as themselves', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: 'demo-snowd-chat', firestore: { host, port: Number(port), rules: fs.readFileSync('firestore.rules', 'utf8') } });
  try {
    await env.clearFirestore();
    const message = { chatId: 'chat', senderId: 'client', type: 'text', content: 'Hi', read: false };
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'users/client'), { role: 'client' });
      await setDoc(doc(db, 'users/operator'), { role: 'operator' });
      await setDoc(doc(db, 'users/staff'), { role: 'admin' });
      await setDoc(doc(db, 'chats/chat'), { participants: ['client', 'operator'] });
      await setDoc(doc(db, 'messages/one'), { ...message, reactions: { operator: '👍' } });
      await setDoc(doc(db, 'supportChats/support_client/messages/reply'), { senderId: 'SNOWD_ADMIN', content: 'Refund approved', read: false });
      await setDoc(doc(db, 'claims/claim'), { claimantId: 'client', status: 'open' });
    });
    const client = env.authenticatedContext('client').firestore();
    const operator = env.authenticatedContext('operator').firestore();
    const staff = env.authenticatedContext('staff').firestore();

    await assertSucceeds(setDoc(doc(client, 'messages/two'), message));
    await assertFails(setDoc(doc(client, 'messages/fake-sender'), { ...message, senderId: 'system' }));
    await assertFails(setDoc(doc(client, 'messages/fake-type'), { ...message, type: 'system' }));
    await assertFails(updateDoc(doc(client, 'messages/one'), { type: 'system' }));

    await assertSucceeds(updateDoc(doc(client, 'messages/one'), { 'reactions.client': '❤️' }));
    await assertSucceeds(updateDoc(doc(client, 'messages/one'), { 'reactions.client': deleteField() }));
    await assertFails(updateDoc(doc(client, 'messages/one'), { 'reactions.operator': '😡' }));
    await assertFails(updateDoc(doc(client, 'messages/one'), { reactions: {} }));
    await assertSucceeds(updateDoc(doc(operator, 'messages/two'), { 'reactions.operator': '👍' }));

    const support = (id) => doc(client, `supportChats/support_client/messages/${id}`);
    await assertSucceeds(setDoc(support('mine'), { senderId: 'client', content: 'Help', read: false }));
    await assertSucceeds(setDoc(support('mine'), { senderId: 'client', content: 'Help!', read: false }));
    await assertSucceeds(setDoc(support('auto'), { senderId: 'SNOWD_ADMIN', type: 'auto-reply', content: 'Thanks', read: false }));
    await assertFails(setDoc(support('forged'), { senderId: 'SNOWD_ADMIN', content: 'Refund approved', read: false }));
    await assertSucceeds(updateDoc(support('reply'), { read: true }));
    await assertFails(updateDoc(support('reply'), { content: 'Refund doubled' }));
    await assertFails(deleteDoc(support('reply')));
    await assertFails(setDoc(doc(operator, 'supportChats/support_client/messages/other'), { senderId: 'operator', content: 'x' }));

    await assertSucceeds(setDoc(doc(client, 'claims/new'), { claimantId: 'client', status: 'open' }));
    await assertFails(setDoc(doc(client, 'claims/decided'), { claimantId: 'client', status: 'resolved' }));
    await assertFails(updateDoc(doc(client, 'claims/claim'), { status: 'resolved' }));
    await assertSucceeds(updateDoc(doc(staff, 'claims/claim'), { status: 'resolved' }));
  } finally {
    await env.cleanup();
  }
});
