import test from 'node:test';
import assert from 'node:assert/strict';
import { connections, isPeopleField, options, plain } from '../js/relations.js';
import { exportFiles, merge } from '../js/backup.js';

const p = (name, ...fields) => ({
  id: name, name, ink: 0, createdAt: 1, updatedAt: 1, facts: [],
  fields: fields.map(([label, value], i) => ({ id: `f${i}`, label, value })),
});

test('hvilke felter handler om mennesker', () => {
  for (const l of ['Børn', 'Partner', 'Søskende', 'Bedste ven', 'Mor', 'Kollegaer']) assert.ok(isPeopleField(l), l);
  for (const l of ['Yndlingssodavand', 'Filmvaner', 'Kan lide', 'Fødselsdag', 'Farver', 'Mandage']) assert.ok(!isPeopleField(l), l);
});
test('forbindelsen ses fra begge sider, men kun én gang', () => {
  const mette = p('Mette Holm', ['Børn', '@Ida (4 år)\nStorm'], ['Partner', '@Jonas']);
  const jonas = p('Jonas', ['Partner', '@Mette Holm']);
  const ida = p('Ida');
  const all = [mette, jonas, ida];
  assert.deepEqual(connections(ida, all).map(c => [c.person.name, c.as]), [['Mette Holm', 'Forælder']]);
  assert.deepEqual(connections(jonas, all), []);
});
test('forslag', () => {
  const self = p('Mette', ['Børn', '@Ida']);
  const all = [self, p('Ida'), p('Storm Holm'), p('Jonas')];
  const o = (text, label = 'Børn') => options(text, text.length, label, all, self).map(x => x.person?.name ?? `+${x.create}`);
  assert.deepEqual(o(''), ['Storm Holm', 'Jonas']);
  assert.deepEqual(o('sto'), ['Storm Holm']);
  assert.deepEqual(o('Storm (2 år)'), ['Storm Holm', '+Storm']);
  assert.deepEqual(o('Vera (6 år)'), ['+Vera']);
  assert.deepEqual(o('Cola', 'Sodavand'), []);
  assert.deepEqual(o('Hos @jo', 'Sodavand'), ['Jonas', '+Jo']);
  assert.deepEqual(o('@Jonas (5 år)'), []);
  assert.equal(plain('Børn: @Ida, @Ukendt', all), 'Børn: Ida, @Ukendt');
});
test('kopi: links i felter eksporteres og følger navneskift', () => {
  const mette = p('Mette', ['Børn', '@Ida']);
  assert.match(exportFiles([], [mette, p('Ida')])[1][1], /"Børn": "\[\[Ida\]\]"/);
  const renamed = { ...p('Ida Holm'), id: 'Ida', updatedAt: 9 };
  const r = merge({ notes: [], people: [mette, p('Ida')] }, [], [renamed]);
  assert.equal(r.people.find(x => x.id === 'Mette').fields[0].value, '@Ida Holm');
  assert.equal(mette.fields[0].value, '@Ida');
});
