// Koblingen mellem tekst og personer. En kobling er ren tekst: @ efterfulgt af personens navn.

const WORD = /[\p{L}\p{N}]/u;
const fold = s => s.normalize('NFC').toLocaleLowerCase('da');
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
// Navnet skal slutte ved en ordgrænse. Et ejefalds-s er tilladt: "@Mettes datter".
const END = "(?=s?(?!-?[\\p{L}\\p{N}]))";

export const sameName = (a, b) => fold(a) === fold(b);

export const cleanName = s =>
  s.normalize('NFC').replace(/@/g, '').replace(/\s+/g, ' ').trim().slice(0, 80);

/** Find alle koblinger i teksten. Det længste navn vinder: "@Mette Holm" før "@Mette". */
export function findMentions(text, people) {
  const list = [...people].filter(p => p.name);
  if (!list.length || !text.includes('@')) return [];
  const byName = new Map(list.map(p => [fold(p.name), p]));
  const names = list.map(p => p.name).sort((a, b) => b.length - a.length).map(escape);
  const re = new RegExp(`@(${names.join('|')})${END}`, 'giu');
  const out = [];
  for (const m of text.matchAll(re)) {
    if (m.index > 0 && WORD.test(text[m.index - 1])) continue; // fx en mailadresse
    const person = byName.get(fold(m[1]));
    if (person) out.push({ start: m.index, end: m.index + m[0].length, person });
  }
  return out;
}

/** Kendte navne, der står i teksten uden @, fx efter diktering. */
export function findUnlinked(text, people) {
  const all = [...people];
  const linked = findMentions(text, all);
  const done = new Set(linked.map(m => m.person.id));
  const out = [];
  for (const person of all) {
    if (done.has(person.id)) continue;
    const first = person.name.split(' ')[0];
    for (const name of new Set([person.name, first])) {
      if (name.length < 3) continue;
      const hit = [...text.matchAll(new RegExp(`${escape(name)}${END}`, 'gu'))].find(m =>
        !(m.index > 0 && /[\p{L}\p{N}@-]/u.test(text[m.index - 1])) &&
        !linked.some(l => m.index < l.end && m.index + name.length > l.start));
      if (hit) {
        out.push({ person, start: hit.index, end: hit.index + name.length });
        break;
      }
    }
  }
  return out;
}

export function renameInText(text, person, newName, people) {
  let out = text;
  for (const m of findMentions(text, people).reverse()) {
    if (m.person.id === person.id) out = `${out.slice(0, m.start)}@${newName}${out.slice(m.end)}`;
  }
  return out;
}

/**
 * Er brugeren ved at skrive et @navn lige før markøren?
 * Giver forslag til kendte personer og evt. et navn, der kan oprettes.
 */
export function suggest(text, caret, people) {
  const line = text.slice(text.lastIndexOf('\n', caret - 1) + 1, caret);
  const at = line.lastIndexOf('@');
  if (at < 0 || (at > 0 && WORD.test(line[at - 1]))) return null;
  const raw = line.slice(at + 1);
  if (raw.startsWith(' ') || raw.length > 60) return null;
  const query = raw.trim();
  const start = caret - raw.length - 1;
  const end = start + 1 + query.length;
  const all = [...people];
  const q = fold(query);

  const matches = all
    .filter(p => {
      const n = fold(p.name);
      return n.startsWith(q) || n.split(' ').some(w => w.startsWith(q));
    })
    .sort((a, b) =>
      (fold(b.name).startsWith(q) - fold(a.name).startsWith(q)) || a.name.localeCompare(b.name, 'da'));

  const exact = all.find(p => fold(p.name) === q);
  if (exact && raw !== query) return null; // navnet er færdigt, og der er skrevet mellemrum

  let create = null;
  const words = query.split(' ');
  // "@Mette og" er ikke et navn. Ord nummer to og frem skal starte med stort.
  const looksLikeName = /^[\p{L}\p{N}]/u.test(query) && words.length <= 4 &&
    words.slice(1).every(w => /^\p{Lu}/u.test(w)) && !/[,.!?;:]$/.test(query);
  if (query && looksLikeName && !exact) {
    create = cleanName(query[0].toLocaleUpperCase('da') + query.slice(1));
  }
  if (!matches.length && !create) return null;
  return { start, end, matches: matches.slice(0, 6), create };
}
