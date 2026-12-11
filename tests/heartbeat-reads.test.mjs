import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';

// The presence heartbeat rewrites the user's own document every minute, so the profile object is
// replaced up to twice a minute. Nothing that reads Firestore may restart because of that: on
// Nov 13-17 2026 it pushed SNOWD past the free daily reads and onto the bill.
const root = process.env.SNOWD_SRC || '.';
const read = file => fs.readFileSync(path.join(root, file), 'utf8');

/** Runs useWorkOrders with React's dependency rules and counts the documents Firestore would bill. */
function mount(jobCount, auth) {
  const state = [], slots = [], stats = { reads: 0, attached: 0, stopped: 0, fields: [] };
  let hook = 0, effect = 0, dirty = false;
  const react = {
    useState: init => { const i = hook++; if (!(i in state)) state[i] = typeof init === 'function' ? init() : init;
      return [state[i], v => { state[i] = typeof v === 'function' ? v(state[i]) : v; dirty = true; }]; },
    useEffect: (fn, deps) => { const i = effect++, old = slots[i];
      if (!old || deps.some((d, n) => !Object.is(d, old.deps[n]))) slots[i] = { fn, deps, cleanup: old?.cleanup, run: true };
      else slots[i] = { ...old, run: false }; },
  };
  const docs = Array.from({ length: jobCount }, (_, i) => ({ id: `j${i}`, data: () => ({ operatorId: 'op', clientId: 'me' }) }));
  const firestore = {
    collection: (_, name) => ({ name }), doc: (_, name, id) => ({ name, id }), where: field => ({ field }),
    query: (source, filter) => ({ ...source, ...filter }),
    getDoc: async () => { stats.reads++; return { data: () => ({ businessName: 'Op' }) }; },
    onSnapshot: (source, next) => { stats.attached++; stats.reads += docs.length; stats.fields.push(source.field); next({ docs }); return () => { stats.stopped++; }; },
  };
  const exports = {}, code = ts.transpileModule(read('src/hooks/useWorkOrders.ts'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(code, { exports, Promise, Set, Object, require: name => ({
    react, 'firebase/firestore': firestore, '@/lib/firebase': { db: {} }, '@/context/AuthContext': { useAuth: () => auth }, '@/lib/types': {},
    // Other people's names come from their public profile (one billed read each), phones from the API.
    '@/lib/people': { getPublicProfile: async () => { stats.reads++; return { businessName: 'Op' }; }, fetchContacts: async () => ({}) },
  })[name] });
  const render = async () => { do { dirty = false; hook = effect = 0; exports.useWorkOrders();
    for (const s of slots) if (s.run) { s.cleanup?.(); s.cleanup = s.fn(); s.run = false; }
    await new Promise(r => setImmediate(r)); } while (dirty); };
  return { stats, render };
}

test('an hour of heartbeats does not reread work orders', async () => {
  const auth = { user: { uid: 'me' }, profile: { uid: 'me', role: 'client' } };
  const { stats, render } = mount(35, auth);
  await render();
  const first = stats.reads;
  for (let i = 0; i < 60; i++) for (const lastSeen of [null, i]) { auth.profile = { ...auth.profile, lastSeen }; await render(); }
  console.log(`first load ${first} reads, then ${stats.reads - first} extra over 60 heartbeats`);
  assert.equal(stats.reads, first);
  assert.equal(stats.attached, 1);
});

test('work orders still load late, switch role, switch account and stop on sign-out', async () => {
  const auth = { user: null, profile: null };
  const { stats, render } = mount(2, auth);
  await render(); assert.equal(stats.attached, 0);
  auth.user = { uid: 'me' }; await render(); assert.equal(stats.attached, 0);
  auth.profile = { role: 'client' }; await render(); assert.deepEqual(stats.fields, ['clientId']);
  auth.profile = { role: 'operator' }; await render(); assert.deepEqual(stats.fields, ['clientId', 'operatorId']);
  auth.user = { uid: 'other' }; await render(); assert.equal(stats.attached, 3);
  auth.user = null; auth.profile = null; await render(); assert.equal(stats.stopped, 3);
});

test('no effect that loads data depends on the whole profile object', () => {
  const bad = [], whole = new Set(['profile', 'clientProfile', 'operatorProfile']);
  const loads = /\b(onSnapshot|getDocs|getDoc|fetch|stripeConnectFetch|authenticatedFetch)\s*\(/;
  const walk = dir => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).forEach(e => {
    const file = `${dir}/${e.name}`;
    if (e.isDirectory()) return walk(file);
    if (!/\.tsx?$/.test(e.name)) return;
    const source = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    (function visit(n) {
      if (ts.isCallExpression(n) && /(^|\.)useEffect$/.test(n.expression.getText()) && n.arguments[1] && ts.isArrayLiteralExpression(n.arguments[1])
        && loads.test(n.arguments[0].getText()) && n.arguments[1].elements.some(d => whole.has(d.getText())))
        bad.push(`${file}:${source.getLineAndCharacterOfPosition(n.getStart()).line + 1}`);
      ts.forEachChild(n, visit);
    })(source);
  });
  ['src', 'native/src'].forEach(walk);
  assert.deepEqual(bad, []);
});
