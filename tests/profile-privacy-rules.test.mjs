import assert from 'node:assert/strict';
import { test } from 'node:test';
import fs from 'node:fs';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, deleteField, doc, getDoc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';

// Private profiles (users/{uid}) are readable only by their owner and staff. Other people see the
// server-written publicProfiles/{uid}, and "online now" lives in presence/{uid}.
test('profiles are private, public profiles are server-written, presence is self-written', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: 'demo-snowd-privacy', firestore: { host, port: Number(port), rules: fs.readFileSync('firestore.rules', 'utf8') } });
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      await setDoc(doc(db, 'users/client'), { role: 'client', email: 'c@example.com', phone: '4165550100', address: '1 Main St', lat: 43.65, lng: -79.38, idPhotoPath: 'verification/client/id-photo.jpg' });
      await setDoc(doc(db, 'users/operator'), { role: 'operator', idVerified: true, email: 'o@example.com', stripeConnectAccountId: 'acct_1', stripeAccountStatus: 'connected', rating: 4.5, reviewCount: 2, completedJobs: 3 });
      await setDoc(doc(db, 'users/stranger'), { role: 'client' });
      await setDoc(doc(db, 'users/staff'), { role: 'employee' });
      await setDoc(doc(db, 'publicProfiles/operator'), { uid: 'operator', role: 'operator', displayName: 'Plow Co', rating: 4.5, reviewCount: 2 });
      await setDoc(doc(db, 'publicProfiles/client'), { uid: 'client', role: 'client', displayName: 'Casey', rating: 0, reviewCount: 0 });
    });
    const stranger = env.authenticatedContext('stranger').firestore();
    const client = env.authenticatedContext('client').firestore();
    const operator = env.authenticatedContext('operator').firestore();
    const staff = env.authenticatedContext('staff').firestore();
    const anonymous = env.unauthenticatedContext().firestore();

    // C1: another signed-in user can't read or list private profiles.
    await assertFails(getDoc(doc(stranger, 'users/client')));
    await assertFails(getDoc(doc(stranger, 'users/operator')));
    await assertFails(getDocs(query(collection(stranger, 'users'), where('role', '==', 'client'))));
    await assertFails(getDocs(query(collection(stranger, 'users'), where('role', '==', 'operator'))));
    await assertFails(getDoc(doc(operator, 'users/client')));
    // Owner and staff still can.
    await assertSucceeds(getDoc(doc(client, 'users/client')));
    await assertSucceeds(getDoc(doc(staff, 'users/client')));
    await assertSucceeds(getDocs(query(collection(staff, 'users'), where('role', '==', 'client'))));

    // Public profiles: anyone signed in can open one; only operators can be listed; nobody writes.
    await assertSucceeds(getDoc(doc(stranger, 'publicProfiles/operator')));
    await assertSucceeds(getDoc(doc(stranger, 'publicProfiles/client')));
    await assertFails(getDoc(doc(anonymous, 'publicProfiles/operator')));
    const operators = await assertSucceeds(getDocs(query(collection(stranger, 'publicProfiles'), where('role', '==', 'operator'))));
    assert.deepEqual(operators.docs.map(d => d.id), ['operator']);
    await assertFails(getDocs(collection(stranger, 'publicProfiles')));
    await assertFails(getDocs(query(collection(stranger, 'publicProfiles'), where('role', '==', 'client'))));
    await assertFails(setDoc(doc(operator, 'publicProfiles/operator'), { uid: 'operator', role: 'operator', displayName: 'Plow Co', rating: 5, reviewCount: 99 }));
    await assertFails(updateDoc(doc(operator, 'publicProfiles/operator'), { rating: 5 }));
    await assertFails(setDoc(doc(stranger, 'publicProfiles/stranger'), { uid: 'stranger', role: 'operator', idVerified: true }));

    // Presence: self-written heartbeat with only the two fields, readable by signed-in users.
    await assertSucceeds(setDoc(doc(client, 'presence/client'), { isOnline: true, lastSeen: serverTimestamp() }));
    await assertFails(setDoc(doc(client, 'presence/operator'), { isOnline: true, lastSeen: serverTimestamp() }));
    await assertFails(setDoc(doc(client, 'presence/client'), { isOnline: true, lastSeen: new Date(0) }));
    await assertFails(setDoc(doc(client, 'presence/client'), { isOnline: true, lastSeen: serverTimestamp(), phone: '4165550100' }));
    await assertSucceeds(getDoc(doc(operator, 'presence/client')));
    await assertFails(getDocs(collection(operator, 'presence')));

    // ID documents are stored as a path in the owner's private folder, never someone else's.
    await assertSucceeds(updateDoc(doc(client, 'users/client'), { idPhotoPath: 'verification/client/id-photo-2.jpg', idPhotoUrl: deleteField(), verificationStatus: 'pending' }));
    await assertFails(updateDoc(doc(client, 'users/client'), { idPhotoPath: 'verification/operator/id-photo.jpg' }));
    await assertFails(updateDoc(doc(client, 'users/client'), { idPhotoPath: 'chat-photos/client/x.jpg' }));
    await assertSucceeds(updateDoc(doc(client, 'users/client'), { studentTranscriptPath: 'verification/client/transcript-a.pdf' }));
    await assertFails(updateDoc(doc(client, 'users/client'), { studentTranscriptPath: 'verification/client/../operator/x' }));
  } finally {
    await env.cleanup();
  }
});

// H1: the track record shown on profiles is server-owned.
test('people cannot award themselves ratings, review counts, job counts or badges', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: 'demo-snowd-track-record', firestore: { host, port: Number(port), rules: fs.readFileSync('firestore.rules', 'utf8') } });
  try {
    await env.clearFirestore();
    await env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), 'users/operator'), { role: 'operator', idVerified: true, rating: 3, reviewCount: 1, completedJobs: 1 });
    });
    const operator = env.authenticatedContext('operator').firestore();
    for (const forged of [{ rating: 5 }, { reviewCount: 40 }, { completedJobs: 99 }, { totalJobsCompleted: 99 }, { verified: true }, { studentVerified: true }])
      await assertFails(updateDoc(doc(operator, 'users/operator'), forged));
    await assertSucceeds(updateDoc(doc(operator, 'users/operator'), { bio: 'Fast and tidy', pricing: { driveway: { small: 30, medium: 40, large: 50 }, walkway: 10, sidewalk: 10 } }));

    // New accounts start with an empty record; the onboarding defaults (zeros) are fine.
    const fresh = env.authenticatedContext('fresh').firestore();
    const base = { role: 'operator', idVerified: false, accountApproved: false, verificationStatus: 'not-submitted' };
    await assertFails(setDoc(doc(fresh, 'users/fresh'), { ...base, rating: 5, reviewCount: 12 }));
    await assertFails(setDoc(doc(fresh, 'users/fresh'), { ...base, completedJobs: 40 }));
    await assertFails(setDoc(doc(fresh, 'users/fresh'), { ...base, studentVerified: true }));
    await assertFails(setDoc(doc(fresh, 'users/fresh'), { ...base, verificationStatus: 'approved' }));
    await assertFails(setDoc(doc(fresh, 'users/fresh'), { ...base, accountApproved: true }));
    await assertSucceeds(setDoc(doc(fresh, 'users/fresh'), { ...base, rating: 0, reviewCount: 0, completedJobs: 0, verified: false }));
    // Customers start approved, as both onboarding flows write.
    const customer = env.authenticatedContext('customer').firestore();
    await assertSucceeds(setDoc(doc(customer, 'users/customer'), { role: 'client', idVerified: true, accountApproved: true, verificationStatus: 'approved' }));
  } finally {
    await env.cleanup();
  }
});

// H1: reviews come only from the server's review route.
test('reviews cannot be written, edited or removed from the apps', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: 'demo-snowd-reviews', firestore: { host, port: Number(port), rules: fs.readFileSync('firestore.rules', 'utf8') } });
  try {
    await env.clearFirestore();
    const review = { jobId: 'done', reviewerId: 'client', revieweeId: 'operator', clientId: 'client', operatorId: 'operator', rating: 1, comment: 'Late' };
    await env.withSecurityRulesDisabled(async (context) => {
      const db = context.firestore();
      for (const [uid, role] of [['client', 'client'], ['operator', 'operator'], ['stranger', 'client'], ['admin', 'admin']]) await setDoc(doc(db, `users/${uid}`), { role });
      await setDoc(doc(db, 'jobs/done'), { clientId: 'client', operatorId: 'operator', status: 'completed' });
      await setDoc(doc(db, 'reviews/done_client'), review);
    });
    const client = env.authenticatedContext('client').firestore();
    const operator = env.authenticatedContext('operator').firestore();
    const stranger = env.authenticatedContext('stranger').firestore();
    const admin = env.authenticatedContext('admin').firestore();
    // No direct creates, even by the job's own customer, and no fake reviews from strangers.
    await assertFails(setDoc(doc(client, 'reviews/done_client_2'), { ...review, rating: 5 }));
    await assertFails(setDoc(doc(stranger, 'reviews/x'), { ...review, reviewerId: 'stranger', rating: 5 }));
    await assertFails(setDoc(doc(operator, 'reviews/self'), { ...review, reviewerId: 'operator', revieweeId: 'operator', rating: 5 }));
    // The reviewed operator can't edit or delete a bad review; the author can't swap it later.
    await assertFails(updateDoc(doc(operator, 'reviews/done_client'), { rating: 5 }));
    await assertFails(deleteDoc(doc(operator, 'reviews/done_client')));
    await assertFails(updateDoc(doc(client, 'reviews/done_client'), { rating: 5 }));
    await assertFails(deleteDoc(doc(client, 'reviews/done_client')));
    // Both people on the job can still read it; an admin can moderate.
    await assertSucceeds(getDoc(doc(client, 'reviews/done_client')));
    await assertSucceeds(getDoc(doc(operator, 'reviews/done_client')));
    await assertFails(getDoc(doc(stranger, 'reviews/done_client')));
    await assertSucceeds(deleteDoc(doc(admin, 'reviews/done_client')));
  } finally {
    await env.cleanup();
  }
});
