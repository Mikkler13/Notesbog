import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { current, files, wanted } from '../scripts/version.mjs';

test('sw.js har den rigtige version (kør "npm run stamp")', () => assert.equal(current, wanted));
test('alle js-filer kan bruges offline', () => {
  for (const f of readdirSync(new URL('../js/', import.meta.url))) assert.ok(files.includes(`js/${f}`), f);
});
