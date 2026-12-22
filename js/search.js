import { inline } from './categories.js';

const fold = s => s.normalize('NFC').toLocaleLowerCase('da').replace(/[éè]/g, 'e');

export const terms = q => fold(q).split(/\s+/).map(t => t.replace(/^@/, '')).filter(Boolean);
const hasAll = (text, ts) => { const f = fold(text); return ts.every(t => f.includes(t)); };

/** Personer, hvor alle ord findes et sted på kortet, med den linje der bedst forklarer hvorfor. */
export function searchPeople(people, ts) {
  if (!ts.length) return [];
  return [...people].flatMap(person => {
    const lines = [
      ...person.fields.filter(f => f.value.trim()).map(f => `${f.label}: ${inline(f.value)}`),
      ...person.facts.map(f => f.text),
    ];
    if (!hasAll([person.name, ...lines].join('\n'), ts)) return [];
    const inName = hasAll(person.name, ts);
    const why = lines.find(l => hasAll(l, ts)) ?? lines.find(l => ts.some(t => fold(l).includes(t)));
    return [{ person, inName, why: inName ? lines[0] : why }];
  }).sort((a, b) => b.inName - a.inName || a.person.name.localeCompare(b.person.name, 'da'));
}

export const searchNotes = (notes, ts, dayText) =>
  ts.length ? notes.filter(n => hasAll(`${n.text}\n${dayText(n.date)}`, ts)) : [];

/** Lange noter klippes, så det fundne ord er synligt. */
export function snippet(text, ts) {
  const at = Math.min(...ts.map(t => fold(text).indexOf(t)).filter(i => i >= 0));
  if (!Number.isFinite(at) || at < 70) return text;
  const from = text.lastIndexOf(' ', at - 35) + 1;
  return `… ${text.slice(from)}`;
}

/** Steder i teksten, der skal fremhæves. */
export function hits(text, ts) {
  const f = fold(text);
  if (f.length !== text.length) return [];
  const all = [];
  for (const t of ts) for (let i = f.indexOf(t); i >= 0; i = f.indexOf(t, i + t.length)) all.push([i, i + t.length]);
  all.sort((a, b) => a[0] - b[0]);
  const out = [];
  for (const [s, e] of all) {
    if (out.length && s <= out.at(-1)[1]) out.at(-1)[1] = Math.max(out.at(-1)[1], e);
    else out.push([s, e]);
  }
  return out;
}
