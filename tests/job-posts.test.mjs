import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';
function load(path, mocks = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, {
    exports, require: name => { if (name in mocks) return mocks[name]; throw Error(name); },
  });
  return exports;
}
const discovery = load('src/lib/operatorDiscovery.ts', { './types': {}, '@/lib/types': {} });
const posts = load('src/lib/jobPosts.ts', { '@/lib/operatorDiscovery': discovery, '@/lib/types': {} });

const post = { lat: 43.65, lng: -79.38, address: '1 King St', city: 'Toronto', province: 'ON', postalCode: 'M5H 1A1', serviceTypes: ['driveway'], paymentMethod: 'cash' };
const operator = { role: 'operator', idVerified: true, isAvailable: true, lat: 43.66, lng: -79.39, serviceRadius: 10, serviceAreaMode: 'radius' };

test('a verified nearby operator who clears the areas can take a cash post', () => {
  assert.equal(posts.postMismatch(post, operator), null);
});

test('unverified, far-away or wrong-area operators cannot take a post', () => {
  assert.match(posts.postMismatch(post, { ...operator, idVerified: false }), /verification/);
  assert.match(posts.postMismatch(post, { ...operator, lat: 45.42, lng: -75.69 }), /service area/);
  assert.match(posts.postMismatch({ ...post, serviceTypes: ['backyard-patio'] }, { ...operator, serviceTypes: ['driveway'] }), /don’t clear/);
});

test('card posts only reach operators who can take card payments', () => {
  assert.match(posts.postMismatch({ ...post, paymentMethod: 'credit' }, operator), /card/);
  assert.equal(posts.postMismatch({ ...post, paymentMethod: 'credit' }, { ...operator, stripeConnectAccountId: 'acct_1', stripeAccountStatus: 'connected' }), null);
});

test('an open post past its time counts as expired', () => {
  const now = Date.now();
  assert.equal(posts.isPostLive({ status: 'open', expiresAt: now + 60000 }, now), true);
  assert.equal(posts.isPostLive({ status: 'open', expiresAt: now - 1 }, now), false);
  assert.equal(posts.postState({ status: 'open', expiresAt: { toMillis: () => now - 1 } }, now), 'expired');
  assert.equal(posts.postState({ status: 'claimed', expiresAt: now - 1 }, now), 'claimed');
});

test('the board view leaves out the street address and customer', () => {
  const view = posts.toBoardPost({ ...post, id: 'p1', clientId: 'client', offer: 40, propertySize: 'medium', specialInstructions: '', scheduleMode: 'asap', scheduledTime: 'ASAP', createdAt: 1, expiresAt: 2 }, operator);
  assert.equal(view.address, undefined);
  assert.equal(view.postalCode, undefined);
  assert.equal(view.clientId, undefined);
  assert.equal(view.offer, 40);
  assert.ok(view.distanceKm > 0 && view.distanceKm < 3);
});

test('an offer can be any whole number of cents in range', () => {
  for (let cents = 1000; cents <= 100000; cents += 1) assert.equal(posts.isValidOffer(cents / 100), true, `$${cents / 100}`);
  for (const offer of [9.99, 1000.01, 10.205, NaN, Infinity]) assert.equal(posts.isValidOffer(offer), false, `${offer}`);
});
