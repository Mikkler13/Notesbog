// En kopi er en zip-fil med to udgaver af det samme:
// notesbog.json bruges til at gendanne, og Markdown-filerne kan læses i fx Obsidian.
import { cleanName, findMentions, renameInText, sameName } from './mentions.js';
import { entries } from './categories.js';
import { dateText } from './dates.js';

const enc = new TextEncoder();

// ---------- Zip ----------

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = bytes => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

/** files: [[sti, tekst]]. Uden komprimering, så den kan laves med det samme ved et tryk. */
export function zip(files, now = new Date()) {
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const day = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  const header = (size, fill) => {
    const v = new DataView(new ArrayBuffer(size));
    fill(v);
    return new Uint8Array(v.buffer);
  };
  for (const [path, text] of files) {
    const name = enc.encode(path);
    const data = enc.encode(text);
    const common = (v, at) => {
      v.setUint16(at, 20, true); v.setUint16(at + 2, 0x800, true); v.setUint16(at + 4, 0, true);
      v.setUint16(at + 6, time, true); v.setUint16(at + 8, day, true);
      v.setUint32(at + 10, crc32(data), true);
      v.setUint32(at + 14, data.length, true); v.setUint32(at + 18, data.length, true);
      v.setUint16(at + 22, name.length, true);
    };
    const local = header(30, v => { v.setUint32(0, 0x04034b50, true); common(v, 4); });
    const start = offset;
    central.push(header(46, v => {
      v.setUint32(0, 0x02014b50, true); v.setUint16(4, 20, true); common(v, 6);
      v.setUint32(42, start, true);
    }), name);
    parts.push(local, name, data);
    offset += local.length + name.length + data.length;
  }
  const size = central.reduce((n, p) => n + p.length, 0);
  const end = header(22, v => {
    v.setUint32(0, 0x06054b50, true);
    v.setUint16(8, files.length, true); v.setUint16(10, files.length, true);
    v.setUint32(12, size, true); v.setUint32(16, offset, true);
  });
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}

export async function unzipOne(bytes, wanted) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('Ikke en zip-fil');
  let at = v.getUint32(end + 16, true);
  for (let i = v.getUint16(end + 10, true); i > 0; i--) {
    const method = v.getUint16(at + 10, true);
    const size = v.getUint32(at + 20, true);
    const nameLen = v.getUint16(at + 28, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    if (name === wanted || (name.endsWith(`/${wanted}`) && !name.startsWith('__MACOSX'))) {
      const local = v.getUint32(at + 42, true);
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const data = bytes.subarray(start, start + size);
      if (method === 0) return new TextDecoder().decode(data);
      const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Response(stream).text();
    }
    at += 46 + nameLen + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
  }
  throw new Error(`${wanted} mangler`);
}

// ---------- Eksport ----------

function fileNames(people) {
  const used = new Set();
  return new Map(people.map(p => {
    const base = p.name.replace(/[\\/:*?"<>|#^[\]]/g, '-').replace(/^\.+|\.+$/g, '') || 'Uden navn';
    let name = base;
    for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`;
    used.add(name.toLowerCase());
    return [p.id, name];
  }));
}

/** Ét punkt skrives som tekst, flere som en liste. */
const yaml = list => JSON.stringify(list.length === 1 ? list[0] : list);

export function exportFiles(notes, people, now = new Date()) {
  const names = fileNames(people);
  const link = p => (names.get(p.id) === p.name ? `[[${p.name}]]` : `[[${names.get(p.id)}|${p.name}]]`);
  const linked = text => {
    let out = text;
    for (const m of findMentions(text, people).reverse()) out = out.slice(0, m.start) + link(m.person) + out.slice(m.end);
    return out;
  };
  const files = [['notesbog.json', JSON.stringify(
    { app: 'notesbog', version: 1, savedAt: now.toISOString(), notes, people }, null, 1)]];

  const days = new Map();
  for (const n of [...notes].sort((a, b) => a.createdAt - b.createdAt)) {
    if (!days.has(n.date)) days.set(n.date, []);
    days.get(n.date).push(linked(n.text.trim()));
  }
  for (const [date, texts] of [...days].sort()) files.push([`Dagbog/${date}.md`, `${texts.join('\n\n---\n\n')}\n`]);

  for (const p of people) {
    const top = p.fields.filter(f => f.value.trim()).map(f => `${JSON.stringify(f.label || 'Andet')}: ${yaml(entries(linked(f.value)))}`);
    const section = (kind, title) => {
      const list = p.facts.filter(f => f.kind === kind);
      if (!list.length) return '';
      return `\n## ${title}\n\n${list.map(f => {
        const text = f.text.replace(/\n/g, ' ');
        const when = f.date ? ` (${dateText(f.date)}${f.yearly ? ', hvert år' : ''})` : '';
        const from = f.noteDate ? ` [[${f.noteDate}]]` : '';
        return `- ${kind === 'citat' ? `»${text}«` : text}${when}${from}`;
      }).join('\n')}\n`;
    };
    files.push([`Personer/${names.get(p.id)}.md`,
      `${top.length ? `---\n${top.join('\n')}\n---\n\n` : ''}# ${p.name}\n` +
      section('fakta', 'Fakta') + section('citat', 'Citater') + section('begivenhed', 'Begivenheder')]);
  }
  return files;
}

// ---------- Gendannelse ----------

const str = (v, max = 1e6) => (typeof v === 'string' ? v.slice(0, max) : '');
const num = v => (Number.isFinite(v) ? v : 0);
const goodId = v => typeof v === 'string' && /^[\w-]{1,64}$/.test(v);
const isDate = v => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v);
const isWhen = v => isDate(v) || (typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v));
const arr = v => (Array.isArray(v) ? v : []);

/** Læs en kopi, og behold kun det, appen kender. Kaster en fejl, hvis filen ikke er en kopi. */
export async function readBackup(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const json = bytes[0] === 0x50 && bytes[1] === 0x4b
    ? await unzipOne(bytes, 'notesbog.json') : new TextDecoder().decode(bytes);
  const raw = JSON.parse(json);
  if (raw?.app !== 'notesbog') throw new Error('Ikke en Notesbog-kopi');
  return {
    savedAt: str(raw.savedAt, 40),
    notes: arr(raw.notes).filter(n => goodId(n?.id) && isDate(n.date) && str(n.text).trim()).map(n => ({
      id: n.id, date: n.date, text: str(n.text), createdAt: num(n.createdAt), updatedAt: num(n.updatedAt),
      ...(n.manual === true && { manual: true }),
    })),
    people: arr(raw.people).filter(p => goodId(p?.id) && cleanName(str(p.name))).map(p => ({
      id: p.id, name: cleanName(p.name), ink: Number.isInteger(p.ink) ? Math.abs(p.ink) % 8 : 0,
      createdAt: num(p.createdAt), updatedAt: num(p.updatedAt),
      fields: arr(p.fields).filter(f => goodId(f?.id)).map(f => ({
        id: f.id, label: str(f.label, 200), value: str(f.value), ...(f.custom && { custom: true }),
      })),
      facts: arr(p.facts).filter(f => goodId(f?.id) && str(f.text).trim()).map(f => ({
        id: f.id, text: str(f.text), createdAt: num(f.createdAt),
        kind: ['fakta', 'citat', 'begivenhed'].includes(f.kind) ? f.kind : 'fakta',
        ...(isWhen(f.date) && { date: f.date, yearly: f.yearly === true }),
        ...(goodId(f.noteId) && { noteId: f.noteId }),
        ...(isDate(f.noteDate) && { noteDate: f.noteDate }),
      })),
    })),
  };
}

/**
 * Flet en kopi ind i det, der allerede er på telefonen. Intet slettes, og den nyeste udgave vinder.
 * Returnerer kun de rækker, der skal gemmes.
 */
export function merge(backup, notes, people) {
  const now = new Map([...people].map(p => [p.id, p]));
  const changed = new Map();
  const finalName = new Map();
  const copied = []; // felter fra kopien, hvor navne kan have skiftet
  const put = p => { now.set(p.id, p); changed.set(p.id, p); };
  for (const p of backup.people) {
    const mine = now.get(p.id);
    const twin = [...now.values()].find(x => x.id !== p.id && sameName(x.name, p.name));
    if (mine && mine.updatedAt >= p.updatedAt) finalName.set(p.id, mine.name);
    else if (twin && !mine) {
      // Samme navn oprettet to gange: saml det på den person, der findes i forvejen.
      const both = structuredClone(twin);
      for (const f of p.fields.filter(x => x.value.trim())) {
        const same = both.fields.filter(x => x.label === f.label);
        const empty = same.find(x => !x.value.trim());
        if (empty) {
          empty.value = f.value;
          copied.push(empty);
        } else if (!same.some(x => x.value === f.value)) {
          const extra = { ...f, custom: true };
          both.fields.push(extra);
          copied.push(extra);
        }
      }
      both.facts.push(...p.facts.filter(f => !both.facts.some(x => x.id === f.id)));
      both.updatedAt = Math.max(both.updatedAt, p.updatedAt) + 1;
      put(both);
      finalName.set(p.id, both.name);
    } else {
      let name = p.name;
      for (let i = 2; [...now.values()].some(x => x.id !== p.id && sameName(x.name, name)); i++) name = `${p.name} ${i}`;
      const row = { ...p, name, fields: p.fields.map(f => ({ ...f })) };
      copied.push(...row.fields);
      put(row);
      finalName.set(p.id, name);
    }
  }
  const relink = text => {
    for (const p of backup.people) {
      if (finalName.get(p.id) !== p.name) text = renameInText(text, p, finalName.get(p.id), backup.people);
    }
    return text;
  };
  for (const f of copied) f.value = relink(f.value);
  const have = new Map([...notes].map(n => [n.id, n]));
  const newNotes = backup.notes
    .filter(n => !have.has(n.id) || have.get(n.id).updatedAt < n.updatedAt)
    .map(n => ({ ...n, text: relink(n.text) }));
  return { notes: newNotes, people: [...changed.values()] };
}
