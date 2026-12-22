import test from 'node:test';
import assert from 'node:assert/strict';
import { findMentions, findUnlinked, renameInText, suggest } from '../js/mentions.js';
import { localISO, relativeDay } from '../js/dates.js';

const P = (...names) => names.map(name => ({ id: name, name }));
const ids = (t, p) => findMentions(t, p).map(m => m.person.id);

test('det længste navn vinder', () => {
  assert.deepEqual(ids('Frokost med @Mette Holm og @Mette.', P('Mette', 'Mette Holm')), ['Mette Holm', 'Mette']);
});
test('ejefald og store/små bogstaver kobles', () => {
  assert.deepEqual(ids('@Mettes datter, @søren', P('Mette', 'Søren')), ['Mette', 'Søren']);
});
test('mailadresser og længere navne kobles ikke', () => {
  assert.deepEqual(ids('a@mette.dk @Metteline @Mette-Marie', P('Mette')), []);
});
test('specialtegn i navne er ufarlige', () => {
  assert.deepEqual(ids('Hej @Ole (nabo)!', P('Ole (nabo)')), ['Ole (nabo)']);
});
test('omdøbning retter kun den rigtige person', () => {
  const p = P('Mette', 'Mette Holm');
  assert.equal(renameInText('@Mettes hund og @Mette Holm', p[0], 'Mette Juhl', p), '@Mette Juhls hund og @Mette Holm');
});
test('navne uden @ foreslås, men ikke når de er koblet', () => {
  const p = P('Mette Holm', 'Anders');
  const [hit, ...rest] = findUnlinked('Så Mettes have med @Anders', p);
  assert.equal(rest.length, 0);
  assert.deepEqual([hit.person.id, hit.start, hit.end], ['Mette Holm', 3, 8]);
  assert.deepEqual(findUnlinked('Metteline var der', p), []);
});
test('forslag mens man skriver', () => {
  const p = P('Mette Holm', 'Anders Bach');
  const at = t => suggest(t, t.length, p);
  assert.equal(at('Hej @me').matches[0].name, 'Mette Holm');
  assert.equal(at('Hej @ba').matches[0].name, 'Anders Bach');
  assert.equal(at('Hej @sofie').create, 'Sofie');
  assert.equal(at('Hej @Sofie L').create, 'Sofie L');
  assert.equal(at('Hej @Sofie var glad'), null);
  assert.equal(at('Hej @Mette Holm '), null);
  assert.equal(at('mail@me'), null);
  assert.equal(at('@me\nny linje'), null);
  assert.equal(at('Hej @').matches.length, 2);
});
test('datoer er lokale', () => {
  const now = new Date(2026, 11, 22, 0, 30);
  assert.equal(localISO(now), '2026-12-22');
  assert.equal(relativeDay('2026-12-21', now), 'I går');
  assert.equal(relativeDay('2026-12-06', now), 'Søndag 6. december');
  assert.equal(relativeDay('2025-12-06', now), 'Lørdag 6. december 2025');
});
