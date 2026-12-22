import test from 'node:test';
import assert from 'node:assert/strict';
import { addToField, categories, inline, missing, prune, renameLabel } from '../js/categories.js';

const p = (id, ...fields) => ({ id, fields: fields.map(([label, value, custom = true], i) => ({ id: `${id}${i}`, label, value, custom })) });

test('kategorier genbruges på tværs, mest brugte først', () => {
  const a = p('a', ['Film', 'Gys'], ['Sodavand', 'Cola'], ['Børn', 'Ida', false]);
  const b = p('b', ['sodavand ', 'Fanta'], ['', '']);
  assert.deepEqual(categories([a, b]), ['Sodavand', 'Film']);
  assert.deepEqual(missing(b, [a, b]), ['Film']);
});
test('der lægges til uden at overskrive eller gentage', () => {
  const a = p('a', ['Sodavand', 'Cola']);
  addToField(a, 'sodavand', 'Fanta', 'x');
  addToField(a, 'Sodavand', 'cola', 'x');
  addToField(a, 'Film', 'Gys', 'x');
  assert.deepEqual(a.fields.map(f => f.value), ['Cola\nFanta', 'Gys']);
  assert.equal(inline(' Cola\n\nFanta '), 'Cola, Fanta');
});
test('tomme rækker ryddes, men en ny kategori overlever', () => {
  const a = p('a', ['Sodavand', ''], ['Ny', ''], ['', ''], ['Partner', '', false]);
  assert.equal(prune(a, [a, p('b', ['Sodavand', 'Cola'])]), true);
  assert.deepEqual(a.fields.map(f => f.label), ['Ny', 'Partner']);
});
test('omdøbning hos alle', () => {
  const a = p('a', ['Film', 'x']); const b = p('b', ['film', 'y']);
  assert.equal(renameLabel([a, b, p('c')], 'Film', 'Filmvaner').length, 2);
  assert.equal(b.fields[0].label, 'Filmvaner');
});
