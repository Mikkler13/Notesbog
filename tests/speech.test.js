import test from 'node:test';
import assert from 'node:assert/strict';
import { findStrangers, linkSpoken } from '../js/speech.js';

const link = (text, ...names) => {
  const people = names.map(name => ({ id: name, name }));
  const add = name => { const p = { id: name, name }; people.push(p); return p; };
  return linkSpoken(text, () => [...people], add);
};
const t = (...a) => link(...a).text;

test('fornavn, fuldt navn, ejefald og anden stavemåde kobles', () => {
  assert.equal(t('Frokost med Mette i dag', 'Mette Holm'), 'Frokost med @Mette Holm i dag');
  assert.equal(t('Mette Holm ringede', 'Mette Holm', 'Mette Juhl'), '@Mette Holm ringede');
  assert.equal(t('Mettes datter', 'Mette Holm'), '@Mette Holms datter');
  assert.equal(t('Så Sophie og Christian', 'Sofie Lund', 'Kristian'), 'Så @Sofie Lund og @Kristian');
  assert.equal(t('Jonas var der', 'Jonas'), '@Jonas var der');
});
test('tvivl kobles ikke', () => {
  for (const [text, ...p] of [
    ['Mette ringede', 'Mette Holm', 'Mette Juhl'], ['Mette Juhl ringede', 'Mette Holm'],
    ['Mette Juhl ringede', 'Mette'], ['Andreas ringede', 'Andrea'], ['Bo ved havet', 'Bo'],
    ['en mark med mette', 'Mette'], ['Metteline', 'Mette'], ['@Mette Holm ringede', 'Mette Holm'],
  ]) assert.equal(t(text, ...p), text);
});
test('én kobling pr. person pr. linje', () => {
  assert.equal(t('Mette kom. Mette gik.\nMette sov', 'Mette'), '@Mette kom. Mette gik.\n@Mette sov');
});
test('ny person og snabel-a', () => {
  const r = link('Mødte ny person Sofie Lund i dag', 'Mette');
  assert.equal(r.text, 'Mødte @Sofie Lund i dag');
  assert.equal(r.created[0].name, 'Sofie Lund');
  assert.equal(t('Så snabel-a Mette og @ Anders', 'Mette Holm'), 'Så @Mette Holm og @Anders');
  assert.equal(link('ny person Mette', 'Mette Holm').created.length, 0);
});
test('ukendte navne foreslås', () => {
  const s = (text, ...p) => findStrangers(text, p.map(name => ({ id: name, name }))).map(x => x.name);
  assert.deepEqual(s('Frokost med Sofie Lund og Anders'), ['Sofie Lund', 'Anders']);
  assert.deepEqual(s('Frokost med mange og Mette', 'Mette Holm'), []);
  assert.deepEqual(s('Kaffe med Mette og Sofie Lund.', 'Mette Holm'), ['Sofie Lund']);
  assert.deepEqual(s('Kaffe med Sophie', 'Sofie Lund'), []);
});
