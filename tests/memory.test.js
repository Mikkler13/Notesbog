import test from 'node:test';
import assert from 'node:assert/strict';
import { countdown, dateText, findDate, soon, upcoming } from '../js/dates.js';
import { hits, searchPeople, snippet, terms } from '../js/search.js';
import { exportFiles, merge, readBackup, unzipOne, zip } from '../js/backup.js';

const base = '2026-12-22'; // en tirsdag
const d = (t, whole) => findDate(t, { base, whole })?.date;

test('datoer i almindelig tekst', () => {
  assert.equal(d('Sofie fylder 30 den 14. marts'), '2027-03-14');
  assert.equal(d('den 24. dec'), '2026-12-24');
  assert.equal(d('Skal føde i februar'), '2027-02');
  assert.equal(d('gift 12. juni 2020'), '2020-06-12');
  assert.equal(d('eksamen på fredag'), '2026-12-25');
  assert.equal(d('ses i morgen'), '2026-12-23');
  assert.equal(d('født 3/4-85', true), '1985-04-03');
  assert.equal(d('24/12 1990', true), '1990-12-24');
  assert.equal(d('22/8', true), '2027-08-22');
  assert.equal(d('februar 2028', true), '2028-02');
  assert.equal(d('29. februar'), '2028-02-29');
});
test('tekst uden dato giver ingen dato', () => {
  for (const t of ['31. februar', 'kl. 10.30', '1/2 time', 'har 3 marsvin', 'majs til aften', 'i marked']) assert.equal(d(t), undefined, t);
});
test('datotekst kan læses igen', () => {
  for (const x of ['2027-03-14', '2027-02', '1990-08-22']) assert.equal(d(dateText(x), true), x);
});

const person = (over = {}) => ({
  id: 'p1', name: 'Mette Holm', ink: 0, createdAt: 1, updatedAt: 10,
  fields: [{ id: 'f1', label: 'Fødselsdag', value: '24. december 1990' }, { id: 'f2', label: 'Børn', value: 'Ida' }],
  facts: [
    { id: 'x1', kind: 'fakta', text: 'Bedste is er pistacie', createdAt: 1, noteId: 'n1', noteDate: '2026-12-06' },
    { id: 'x2', kind: 'begivenhed', text: 'Skal føde', date: '2027-02', yearly: false, createdAt: 1 },
    { id: 'x3', kind: 'begivenhed', text: 'Bryllupsdag', date: '2015-06-12', yearly: true, createdAt: 1 },
    { id: 'x4', kind: 'begivenhed', text: 'Gammel', date: '2020-01-01', yearly: false, createdAt: 1 },
  ],
  ...over,
});
const note = { id: 'n1', date: '2026-12-06', text: 'Frokost med @Mette Holm', createdAt: 1, updatedAt: 10 };

test('kommende datoer', () => {
  const now = new Date(2026, 11, 22);
  const list = upcoming([person()], now);
  assert.deepEqual(list.map(x => [x.date, x.text]), [
    ['2026-12-24', 'Fylder 36'], ['2027-02', 'Skal føde'], ['2027-06-12', 'Bryllupsdag']]);
  assert.equal(soon(list, now).length, 1);
  assert.equal(countdown('2026-12-23', now), 'I morgen');
});

test('søgning finder person via fakta og viser hvorfor', () => {
  assert.equal(searchPeople([person()], terms('PISTACIE'))[0].why, 'Bedste is er pistacie');
  assert.equal(searchPeople([person()], terms('mette ida')).length, 1);
  assert.equal(searchPeople([person()], terms('mette vanilje')).length, 0);
  assert.deepEqual(hits('is og Is', ['is']), [[0, 2], [6, 8]]);
  assert.match(snippet(`${'ord '.repeat(60)}pistacie`, ['pistacie']), /^… .{0,50}pistacie$/);
});

test('kopi kan gemmes, læses og gendannes uændret', async () => {
  const blob = zip(exportFiles([note], [person()]));
  const copy = await readBackup(blob);
  assert.deepEqual(copy.notes, [note]);
  assert.deepEqual(copy.people, [person({ facts: person().facts.map(f => ({ ...f })) })]
    .map(p => ({ ...p, facts: p.facts.map(({ yearly, ...f }) => (f.date ? { ...f, yearly } : f)) })));
  const bytes = new Uint8Array(await blob.arrayBuffer());
  assert.equal(await unzipOne(bytes, 'Dagbog/2026-12-06.md'), 'Frokost med [[Mette Holm]]\n');
  assert.match(await unzipOne(bytes, 'Personer/Mette Holm.md'), /"Børn": "Ida"[\s\S]*- Bedste is er pistacie \[\[2026-12-06\]\]/);
  assert.deepEqual(merge(copy, [note], [person()]), { notes: [], people: [] });
  assert.equal(merge(copy, [], []).notes.length, 1);
});
test('flere punkter bliver til en liste i Markdown', () => {
  const p = person({ fields: [{ id: 'a', label: 'Sodavand', value: 'Cola\nFanta', custom: true }] });
  assert.match(exportFiles([], [p]).at(-1)[1], /"Sodavand": \["Cola","Fanta"\]/);
});
test('andre filer afvises', async () => {
  for (const t of ['hej', '{}', 'PK....']) await assert.rejects(readBackup(new Blob([t])));
});
test('gendannelse: nyeste vinder, navneskift følger med, dubletter samles', () => {
  const copy = { notes: [note, { ...note, id: 'n2' }], people: [person()] };
  const renamed = person({ name: 'Mette Juhl', updatedAt: 99 });
  const a = merge(copy, [{ ...note, updatedAt: 99 }], [renamed]);
  assert.deepEqual([a.people.length, a.notes.length, a.notes[0].text], [0, 1, 'Frokost med @Mette Juhl']);
  const twin = person({ id: 'p9', name: 'mette holm', facts: [], fields: [{ id: 'q', label: 'Børn', value: '' }] });
  const b = merge(copy, [], [twin]).people;
  assert.equal(b.length, 1);
  assert.deepEqual([b[0].id, b[0].fields[0].value, b[0].facts.length], ['p9', 'Ida', 4]);
  assert.equal(twin.facts.length, 0);
});
