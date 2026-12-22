// Beregner appens version ud fra indholdet af de filer, sw.js gemmer til offline brug.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = f => readFileSync(new URL(f, root));
const sw = read('sw.js').toString();

export const files = [...sw.match(/const FILES = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)]
  .map(m => (m[1] === './' ? 'index.html' : m[1]));
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(read(f));
hash.update(sw.replace(/const VERSION = '.*';/, ''));
export const wanted = hash.digest('hex').slice(0, 10);
export const current = sw.match(/const VERSION = '(.*)';/)[1];

if (process.argv[1] === new URL(import.meta.url).pathname) {
  writeFileSync(new URL('sw.js', root), sw.replace(/const VERSION = '.*';/, `const VERSION = '${wanted}';`));
  console.log(`Version ${wanted}`);
}
