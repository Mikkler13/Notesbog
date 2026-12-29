// Forbindelser mellem personer. De skrives i felterne som @navn, ligesom i noter.
import { sameLabel } from './categories.js';
import { cleanName, findMentions, findUnlinked, sameName, suggest } from './mentions.js';

const fold = s => s.normalize('NFC').toLocaleLowerCase('da');
const PEOPLE_FIELD = /partner|kæreste|ægtefælle|\b(mand|kone|ven|veninde|venner|veninder|mor|far|chef|eks)\b|børn|barn|søn|datter|døtre|forældre|søskende|bror|brødre|søster|søstre|kolleg|familie|onkel|tante|moster|faster|morbror|farbror|nevø|niece|fætter|kusine|svoger|svigerinde|bedste|mormor|morfar|farmor|farfar/i;

/** Handler feltet om mennesker? Så foreslås personer uden at man skriver @. */
export const isPeopleField = label => PEOPLE_FIELD.test(label);

const INVERSE = [
  [/^(partner|kæreste|ægtefælle|mand|kone)$/i, 'Partner'],
  [/^(børn|barn|søn|sønner|datter|døtre)$/i, 'Forælder'],
  [/^(forældre|mor|far)$/i, 'Barn'],
  [/^(søskende|bror|brødre|søster|søstre)$/i, 'Søskende'],
  [/^(ven|veninde|venner|veninder)$/i, 'Ven'],
  [/^(kollega|kolleger|kollegaer)$/i, 'Kollega'],
];

/** Hvem peger på denne person? Det regnes ud, så intet skrives på den andens kort. */
export function connections(person, people) {
  const all = [...people];
  const mentioned = p => new Set(p.fields.flatMap(f => findMentions(f.value, all).map(m => m.person.id)));
  const own = mentioned(person);
  return all.filter(p => p.id !== person.id && !own.has(p.id)).flatMap(p => {
    const field = p.fields.find(f => findMentions(f.value, all).some(m => m.person.id === person.id));
    if (!field) return [];
    const label = field.label.trim();
    return [{ person: p, as: INVERSE.find(([re]) => re.test(label))?.[1] ?? (label ? `Under ${label}` : 'Forbundet'), label }];
  }).sort((a, b) => a.person.name.localeCompare(b.person.name, 'da'));
}

const NAME = "\\p{Lu}[\\p{L}'’-]*";
const LEADING = new RegExp(`^\\s*(${NAME}(?: ${NAME}){0,3})(?=$|[^\\p{L}\\p{N}])`, 'u');

/**
 * Forslag til det punkt, der skrives i.
 * Returnerer [{ start, end, person } eller { start, end, create }].
 */
export function options(text, caret, label, people, self) {
  const others = [...people].filter(p => p.id !== self.id);
  const s = suggest(text, caret, others);
  if (s) {
    return [...s.matches.map(person => ({ start: s.start, end: s.end, person })),
      ...(s.create ? [{ start: s.start, end: s.end, create: s.create }] : [])];
  }
  if (!isPeopleField(label) || findMentions(text, others).length) return [];
  const used = new Set(self.fields.filter(f => sameLabel(f.label, label))
    .flatMap(f => findMentions(f.value, others).map(m => m.person.id)));
  const free = others.filter(p => !used.has(p.id));
  const typed = text.trim();
  const start = text.length - text.trimStart().length;
  if (!typed) return free.slice(0, 8).map(person => ({ start: 0, end: text.length, person }));

  const q = fold(typed);
  const out = free.filter(p => fold(p.name).split(' ').some((_, i, w) => w.slice(i).join(' ').startsWith(q)))
    .map(person => ({ start, end: start + typed.length, person }));
  for (const hit of findUnlinked(text, free)) if (!out.some(o => o.person === hit.person)) out.push(hit);

  const name = text.match(LEADING)?.[1];
  if (name && !others.some(p => sameName(p.name, name))) out.push({ start, end: start + name.length, create: cleanName(name) });
  return out.slice(0, 8);
}

/** Uden @ foran navnene, til steder hvor teksten bare skal læses. */
export function plain(text, people) {
  let out = text;
  for (const m of findMentions(text, people).reverse()) out = out.slice(0, m.start) + out.slice(m.start + 1);
  return out;
}
