import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';

// The order and payment animation wraps real money calls: it must never change, swallow or repeat their outcome.
const js = ts.transpileModule(fs.readFileSync('native/src/lib/syncRun.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const { syncRun } = await import(`data:text/javascript,${encodeURIComponent(js)}`);

async function play(task, { hideAt } = {}) {
  const log = [];
  let hidden = false, calls = 0;
  const ui = { hidden: () => hidden, celebrate: async () => log.push('celebrate'), close: async () => log.push('close') };
  const wait = async () => { log.push('wait'); if (hideAt === 'wait') hidden = true; };
  const outcome = await syncRun(async () => { calls++; if (hideAt === 'task') hidden = true; return task(); }, ui, 1000, wait).then(value => ({ value }), error => ({ error: error.message }));
  assert.equal(calls, 1);
  return { log, ...outcome };
}

test('success celebrates, closes, and hands the result back', async () => {
  assert.deepEqual(await play(async () => ({ jobId: 'j1' })), { log: ['wait', 'celebrate', 'close'], value: { jobId: 'j1' } });
});
test('a failure closes with no celebration and still reaches the caller', async () => {
  assert.deepEqual(await play(async () => { throw new Error('Card declined'); }), { log: ['close'], error: 'Card declined' });
});
test('a cancelled payment closes with no celebration', async () => {
  assert.deepEqual(await play(async () => false), { log: ['close'], value: false });
});
test('hiding it never cancels the order or celebrates over another screen', async () => {
  assert.deepEqual(await play(async () => 'ok', { hideAt: 'task' }), { log: ['close'], value: 'ok' });
  assert.deepEqual(await play(async () => 'ok', { hideAt: 'wait' }), { log: ['wait', 'close'], value: 'ok' });
});
