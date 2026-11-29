import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file, modules) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(code, { exports, console, Date, Set, Map, Promise, require(name) { if (modules[name]) return modules[name]; throw new Error(name); } });
  return exports;
}

const firestore = { FieldValue: { serverTimestamp: () => 'now', delete: () => '__delete', arrayRemove: v => ['__remove', v] }, Timestamp: { fromMillis: ms => ({ ms }) } };
const { selfServiceAccountDeletion } = load('src/lib/accountDeletion.ts', { 'firebase-admin/firestore': firestore });

/** A tiny in-memory Firestore: enough for the deletion flow's reads, writes and equality queries. */
function fixture({ profile = { role: 'client', email: 'a@b.c' }, jobs = [], claims = [], apple = false } = {}) {
  const docs = new Map([['users/me', profile]]);
  jobs.forEach((job, i) => docs.set(`jobs/j${i}`, job));
  claims.forEach((claim, i) => docs.set(`claims/c${i}`, claim));
  const events = [];
  const snap = path => ({ id: path.split('/').pop(), exists: docs.has(path), data: () => docs.get(path), ref: ref(path) });
  function ref(path) {
    return {
      path,
      get: async () => snap(path),
      set: async data => { docs.set(path, { ...data }); },
      update: async data => { docs.set(path, { ...docs.get(path), ...data }); },
      delete: async () => { docs.delete(path); },
    };
  }
  const query = (collection, field, value) => {
    const get = async () => {
      const matches = [...docs.keys()].filter(p => p.startsWith(`${collection}/`) && p.split('/').length === 2).filter(p => {
        const v = docs.get(p)?.[field];
        return Array.isArray(v) ? v.includes(value) : v === value;
      });
      return { empty: !matches.length, docs: matches.map(snap) };
    };
    return { get, limit: () => ({ get }) };
  };
  const db = {
    doc: ref,
    collection: name => ({ where: (field, _op, value) => query(name, field, value) }),
    batch: () => { const ops = []; return { delete: r => ops.push(r), commit: async () => { for (const r of ops) await r.delete(); } }; },
    recursiveDelete: async r => { events.push(['recursiveDelete', r.path]); docs.delete(r.path); },
    runTransaction: async run => run({ get: r => r.get(), update: (r, d) => { docs.set(r.path, { ...docs.get(r.path), ...d }); }, set: (r, d) => { docs.set(r.path, d); }, create: (r, d) => { docs.set(r.path, d); } }),
  };
  const auth = {
    getUser: async () => ({ email: 'a@b.c', providerData: apple ? [{ providerId: 'apple.com' }] : [] }),
    updateUser: async (uid, data) => events.push(['disable', uid, data]),
    revokeRefreshTokens: async uid => events.push(['revoke', uid]),
    deleteUser: async uid => events.push(['authDelete', uid]),
  };
  const bucket = { deleteFiles: async ({ prefix }) => events.push(['files', prefix]) };
  const run = (appleRevocationReported = false) => selfServiceAccountDeletion({ db, auth, bucket, uid: 'me', email: 'a@b.c', appleRevocationReported });
  return { docs, events, run };
}

test('a customer with no open work is deleted right away', async () => {
  const f = fixture({ jobs: [{ clientId: 'me', status: 'completed', paymentStatus: 'paid' }] });
  assert.deepEqual({ ...(await f.run()) }, { status: 'completed' });
  assert.ok(f.events.some(e => e[0] === 'authDelete' && e[1] === 'me'));
  assert.ok(f.events.some(e => e[0] === 'files' && e[1] === 'verification/me/'));
  assert.equal(f.docs.has('users/me'), false);
  assert.equal(f.docs.get('accountDeletionRequests/me').status, 'completed');
  assert.ok(f.docs.has('jobs/j0'), 'finished job records are kept');
});

test('an open job keeps the account and records a request for support', async () => {
  const f = fixture({ jobs: [{ clientId: 'me', status: 'accepted', paymentStatus: 'pending' }] });
  const result = await f.run();
  assert.equal(result.status, 'requested');
  assert.match(result.reason, /job or payment/);
  assert.ok(f.docs.has('users/me'));
  assert.equal(f.events.length, 0);
  assert.equal(f.docs.get('accountDeletionRequests/me').status, 'requested');
});

test('an open claim waits for support', async () => {
  const f = fixture({ claims: [{ claimantId: 'me', status: 'open' }] });
  assert.equal((await f.run()).status, 'requested');
  assert.ok(f.docs.has('users/me'));
});

test('staff accounts are never self-deleted', async () => {
  const f = fixture({ profile: { role: 'admin' } });
  assert.equal((await f.run()).status, 'requested');
  assert.equal(f.events.length, 0);
});

test('Apple-linked accounts need the app to report token revocation', async () => {
  const unrevoked = fixture({ apple: true });
  assert.equal((await unrevoked.run(false)).status, 'requested');
  assert.ok(unrevoked.docs.has('users/me'));
  assert.equal(unrevoked.events.length, 0);
  const revoked = fixture({ apple: true });
  assert.equal((await revoked.run(true)).status, 'completed');
});
