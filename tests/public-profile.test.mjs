import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function load(file) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  vm.runInNewContext(code, { exports, JSON, Object, Array, Math, Number, Boolean, decodeURIComponent, require: () => ({}) });
  return exports;
}
const { derivePublicProfile, publicProfileKey } = load('src/lib/publicProfile.ts');
const docs = load('src/lib/verificationDocuments.ts');
const plain = value => JSON.parse(JSON.stringify(value));

const operator = {
  role: 'operator', displayName: 'Sam Plow', businessName: 'Sam’s Snow', email: 'sam@example.com', phone: '4165550100',
  address: '12 Elm St', postalCode: 'M5V 1A1', lat: 43.651234, lng: -79.383456, idVerified: true,
  idPhotoUrl: 'https://firebasestorage.googleapis.com/v0/b/x/o/verification%2Fsam%2Fid-photo.jpg?alt=media&token=t',
  idPhotoPath: 'verification/sam/id-photo.jpg', studentTranscriptUrl: 'https://example.com/t', stripeConnectAccountId: 'acct_123',
  stripeAccountStatus: 'connected', stripeCustomerId: 'cus_1', stripePaymentMethods: [{ last4: '4242' }], savedOperators: ['x'],
  propertyDetails: { photos: ['https://x/p.jpg'] }, rating: 4.8, reviewCount: 12, completedJobs: 30, totalJobsCompleted: 999,
  pricing: { driveway: { small: 30, medium: 40, large: 55 }, walkway: 10, sidewalk: 10 }, serviceTypes: ['driveway'], serviceRadius: 12,
  portfolioPhotos: ['https://img/1.jpg', 'javascript:alert(1)'], avatar: 'https://img/a.jpg', city: 'Toronto', province: 'ON',
  isOnline: true, verificationNote: 'note', employeePermissions: ['users'],
};

test('public profiles keep only whitelisted fields and never contact, address, payment or ID data', () => {
  const p = plain(derivePublicProfile('sam', operator));
  for (const key of ['email', 'phone', 'address', 'postalCode', 'idPhotoUrl', 'idPhotoPath', 'studentTranscriptUrl', 'stripeConnectAccountId', 'stripeAccountStatus', 'stripeCustomerId', 'stripePaymentMethods', 'savedOperators', 'propertyDetails', 'isOnline', 'verificationNote', 'employeePermissions', 'totalJobsCompleted'])
    assert.equal(key in p, false, `${key} must not be public`);
  assert.equal(p.displayName, 'Sam Plow');
  assert.equal(p.acceptsCard, true);
  assert.equal(p.idVerified, true);
  assert.equal(p.completedJobs, 30);
  assert.deepEqual(p.portfolioPhotos, ['https://img/1.jpg']);
  // Base coordinates are rounded to about a kilometre.
  assert.equal(Math.round(p.lat * 100) / 100, 43.65);
  assert.ok(Math.abs(p.lat - 43.65) < 1e-9 && Math.abs(p.lng + 79.38) < 1e-9);
});

test('customers publish only a name, photo, city and their rating', () => {
  const p = plain(derivePublicProfile('c', { role: 'client', displayName: 'Casey', email: 'c@x.com', phone: '1', address: '1 Main', lat: 43.1, lng: -79.1, city: 'Ottawa', province: 'ON', idVerified: true, propertyDetails: { photos: ['https://p'] } }));
  assert.deepEqual(Object.keys(p).sort(), ['city', 'displayName', 'province', 'rating', 'reviewCount', 'role', 'uid']);
});

test('staff, disabled and missing accounts have no public profile', () => {
  assert.equal(derivePublicProfile('a', { role: 'admin', displayName: 'Admin' }), null);
  assert.equal(derivePublicProfile('e', { role: 'employee' }), null);
  assert.equal(derivePublicProfile('d', { role: 'operator', disabled: true }), null);
  assert.equal(derivePublicProfile('m', null), null);
});

test('the sync fingerprint ignores key order and catches nested changes', () => {
  const a = derivePublicProfile('sam', operator);
  const b = derivePublicProfile('sam', { ...operator, pricing: { sidewalk: 10, walkway: 10, driveway: { large: 55, medium: 40, small: 30 } } });
  assert.equal(publicProfileKey(a), publicProfileKey(b));
  const c = derivePublicProfile('sam', { ...operator, pricing: { ...operator.pricing, driveway: { small: 31, medium: 40, large: 55 } } });
  assert.notEqual(publicProfileKey(a), publicProfileKey(c));
});

test('ID documents resolve to a path in the owner’s private folder only', () => {
  assert.equal(docs.verificationDocumentPath('sam', 'id', { idPhotoPath: 'verification/sam/id-photo.jpg' }), 'verification/sam/id-photo.jpg');
  assert.equal(docs.verificationDocumentPath('sam', 'id', { idPhotoUrl: operator.idPhotoUrl }), 'verification/sam/id-photo.jpg');
  assert.equal(docs.verificationDocumentPath('sam', 'id', { idPhotoPath: 'verification/other/id.jpg' }), '');
  assert.equal(docs.verificationDocumentPath('sam', 'id', { idPhotoPath: 'verification/sam/../other/id.jpg' }), '');
  assert.equal(docs.verificationDocumentPath('sam', 'id', { idPhotoUrl: 'https://evil.example/o/verification%2Fsam%2Fx' }), '');
  assert.equal(docs.hasIdDocument({ idPhotoPath: 'verification/sam/id.jpg' }), true);
  assert.equal(docs.hasIdDocument({}), false);
});
