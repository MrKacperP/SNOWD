import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const code = ts.transpileModule(fs.readFileSync('native/src/lib/format.ts', 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const format = {};
vm.runInNewContext(code, { exports: format, Date, Intl, require: () => ({}) });

test('the booking days start today and stay seven different days across a clock change', () => {
  // Nov 1 2026 is 25 hours long in Toronto, where adding 24 hours would list it twice.
  const days = format.nextWeek(new Date(2026, 9, 30, 23, 59));
  assert.equal([...days].map(d => `${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}`).join(), '10/30 0,10/31 0,11/1 0,11/2 0,11/3 0,11/4 0,11/5 0');
});
