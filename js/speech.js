// Kobler navne i dikteret tekst til personer, uden at man skal sige eller skrive @.
import { cleanName, findMentions } from './mentions.js';

/** Samme lyd, forskellig stavemåde: Sofie/Sophie, Kristian/Christian, Jakob/Jacob. */
export const sound = s => s.normalize('NFC').toLocaleLowerCase('da')
  .replace(/[éè]/g, 'e').replace(/ph/g, 'f').replace(/th/g, 't').replace(/ch|ck|q/g, 'k')
  .replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k').replace(/z/g, 's').replace(/w/g, 'v').replace(/x/g, 'ks')
  .replace(/(.)\1+/gu, '$1');

const NAME = "\\p{Lu}[\\p{L}'’-]*";
// "ny person Sofie Lund", "snabel-a Sofie" og "@ Sofie" (sådan skriver diktering det).
const COMMAND = new RegExp(`(^|[^\\p{L}\\p{N}])(?:[Nn]y person:?|[Ss]nabel-?\\s?a|@)\\s+(${NAME}(?: ${NAME}){0,2})`, 'gu');
const TOKEN = new RegExp(NAME, 'gu');

/** Passer ordet til navnet? Ejefald tæller med, men "Andreas" er ikke sikkert "Andrea". */
function fits(word, name) {
  const w = sound(word);
  const n = sound(name);
  if (w === n) return 'exact';
  return w === `${n}s` && !n.endsWith('a') ? 'genitive' : null;
}

function whoIsAt(words, people) {
  const full = [];
  const first = [];
  for (const person of people) {
    const parts = person.name.split(' ');
    if (parts.length > 1 && words.length >= parts.length &&
        parts.slice(0, -1).every((p, i) => fits(words[i], p) === 'exact') &&
        fits(words[parts.length - 1], parts.at(-1))) {
      full.push({ person, count: parts.length, genitive: fits(words[parts.length - 1], parts.at(-1)) === 'genitive' });
      continue;
    }
    const fit = fits(words[0], parts[0]);
    // Følges navnet af et andet efternavn, er det nok en anden person.
    if (fit && (fit === 'genitive' || words.length === 1)) first.push({ person, count: 1, genitive: fit === 'genitive' });
  }
  const best = full.length ? full.filter(f => f.count === Math.max(...full.map(x => x.count))) : first;
  return best.length === 1 ? best[0] : null; // to med samme navn: så skal brugeren vælge
}

/** Ordene fra `at` og frem, så længe de står lige efter hinanden og starter med stort. */
const run = (text, at) => text.slice(at).match(new RegExp(`^${NAME}(?: ${NAME}){0,3}`, 'u'))[0].split(' ');

/**
 * Sæt @ på de navne, der er sikre. `create(navn)` kaldes ved "ny person …".
 * Hver person kobles højst én gang pr. linje, så alle linjer om personen når kortet.
 */
export function linkSpoken(text, getPeople, create) {
  const linked = new Set();
  const created = new Set();
  const withCommands = text.replace(COMMAND, (whole, before, name) => {
    const known = whoIsAt(name.split(' '), getPeople());
    if (known) return `${before}${name}`; // kobles nedenfor
    const before_ = new Set(getPeople().map(p => p.id));
    const person = create(cleanName(name));
    if (!before_.has(person.id)) created.add(person);
    linked.add(person);
    return `${before}@${person.name}`;
  });
  const people = getPeople();
  const out = withCommands.split('\n').map(line => {
    const mentions = findMentions(line, people);
    const done = new Set(mentions.map(m => m.person.id));
    const edits = [];
    let skipTo = 0;
    for (const m of line.matchAll(TOKEN)) {
      if (m.index < skipTo) continue;
      if (m.index > 0 && /[\p{L}\p{N}@'’-]/u.test(line[m.index - 1])) continue;
      if (mentions.some(x => m.index < x.end && m.index + m[0].length > x.start)) continue;
      if (m[0].length < 3 && !/[\p{L},] $/u.test(line.slice(0, m.index))) continue; // "Bo" først i en sætning
      const words = run(line, m.index);
      const hit = whoIsAt(words, people);
      if (!hit) continue;
      const said = words.slice(0, hit.count).join(' ');
      skipTo = m.index + said.length;
      if (done.has(hit.person.id)) continue;
      done.add(hit.person.id);
      linked.add(hit.person);
      edits.push([m.index, skipTo, `@${hit.person.name}${hit.genitive ? 's' : ''}`]);
    }
    for (const [s, e, name] of edits.reverse()) line = line.slice(0, s) + name + line.slice(e);
    return line;
  }).join('\n');
  return { text: out, linked: [...linked], created: [...created] };
}

const NOT_NAMES = new Set(['I', 'De', 'Dem', 'Deres', 'Danmark', 'Gud', 'Jul']);
const STRANGER = new RegExp(`(?:^|[^\\p{L}])(?:[Mm]ed|[Hh]os|[Oo]g|[Mm]ødte|[Bb]esøgte|[Rr]ingede til)\\s+(${NAME}(?: ${NAME})?)`, 'gu');

/** Navne på folk, der ikke er oprettet endnu: "Frokost med Sofie Lund". */
export function findStrangers(text, people) {
  const found = new Map();
  for (const m of text.matchAll(STRANGER)) {
    const name = m[1];
    const words = name.split(' ');
    if (NOT_NAMES.has(words[0])) continue;
    if (people.some(p => fits(words[0], p.name.split(' ')[0]) && (words.length === 1 || p.name.split(' ').length === 1 || fits(words[1], p.name.split(' ').at(-1))))) continue;
    const start = m.index + m[0].length - name.length;
    if (!found.has(name)) found.set(name, { name, start, end: start + name.length });
  }
  return [...found.values()].slice(0, 3);
}
