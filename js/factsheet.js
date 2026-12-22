// Arket, hvor man gemmer en fakta, et citat eller en begivenhed på en person.
import { avatar, h, icon, newId } from './ui.js';
import { dateText, findDate, localISO } from './dates.js';
import { cleanName, findMentions, sameName } from './mentions.js';

export const KINDS = { fakta: 'Fakta', citat: 'Citat', begivenhed: 'Begivenhed' };
const YEARLY = /fødselsdag|fylder|bryllupsdag|årsdag/i;
const QUOTES = /^[\s"'»«“”„]+|[\s"'»«“”„]+$/g;

const guessKind = text =>
  /["»«“”]|(^|\s)(siger|sagde|sagt)(\s|:|$)/i.test(text) ? 'citat' : findDate(text) ? 'begivenhed' : 'fakta';

/**
 * options: { fact?, person?, text?, note?, kind?, people, addPerson, onSave(person, fact, oldPerson), onDelete? }
 */
export function openFactSheet({ fact, person = null, text = '', note, kind, people, addPerson, onSave, onDelete, fieldNames = [], onSaveField }) {
  // Navne gemmes uden @, så et punkt på kortet læses som almindelig tekst.
  for (const m of findMentions(text, people()).reverse()) text = text.slice(0, m.start) + text.slice(m.start + 1);
  const base = note?.date ?? localISO();
  const found = fact ? null : findDate(text, { base });
  kind ??= fact?.kind ?? guessKind(text);
  const oldPerson = person;

  const body = h('textarea', { id: 'fact-text', rows: 2, placeholder: 'Fx Bedste is: pistacie' });
  body.value = fact ? fact.text : text.trim();
  const when = h('input', {
    id: 'fact-when', placeholder: 'Fx 14. marts eller februar 2027', autocomplete: 'off', 'aria-describedby': 'fact-read',
  });
  when.value = fact?.date ? dateText(fact.date) : found ? dateText(found.date) : '';
  const whenNote = h('p', { class: 'sub', id: 'fact-read', 'aria-live': 'polite' });
  const yearly = h('input', { type: 'checkbox', checked: fact ? !!fact.yearly : YEARLY.test(text) });
  const yearlyRow = h('label', { class: 'check' }, yearly, 'Gentag hvert år');
  const error = h('p', { class: 'error', role: 'alert' });

  const readWhen = () => (when.value.trim() ? findDate(when.value, { base, whole: true }) : null);
  function showWhen() {
    const d = readWhen();
    whenNote.textContent = !when.value.trim() ? '' : d
      ? (dateText(d.date) === when.value.trim() ? '' : dateText(d.date)) : 'Skriv fx 14. marts eller februar 2027.';
    yearlyRow.hidden = !d || d.date.length !== 10;
  }
  when.addEventListener('input', showWhen);
  let yearlyTouched = !!fact;
  yearly.addEventListener('change', () => { yearlyTouched = true; });
  let whenTouched = !!fact || !!found;
  when.addEventListener('input', () => { whenTouched = true; });
  body.addEventListener('input', () => {
    if (!yearlyTouched) yearly.checked = YEARLY.test(body.value);
    if (whenTouched) return;
    const d = findDate(body.value, { base });
    when.value = d ? dateText(d.date) : '';
    showWhen();
  });

  const kinds = h('div', { class: 'segments', role: 'radiogroup', 'aria-label': 'Type' },
    Object.entries(KINDS).map(([id, label]) => h('label', {},
      h('input', { type: 'radio', name: 'kind', value: id, checked: id === kind, onchange: () => { kind = id; showCategory(); } }),
      h('span', {}, label))));

  // En fakta kan i stedet lægges i en af kategorierne på personkortet.
  const NEW = '\n';
  const under = h('select', { id: 'fact-under' },
    h('option', { value: '' }, 'Fakta uden kategori'),
    fieldNames.map(l => h('option', { value: l }, l)),
    h('option', { value: NEW }, 'Ny kategori …'));
  const newLabel = h('input', { placeholder: 'Fx Yndlingssodavand', 'aria-label': 'Ny kategori', autocomplete: 'off' });
  const underRow = h('div', { class: 'stack' },
    h('label', { class: 'sub', for: 'fact-under' }, 'Gem under'), under, newLabel);
  function showCategory() {
    underRow.hidden = !!fact || kind !== 'fakta';
    newLabel.hidden = under.value !== NEW;
    dateBox.hidden = !underRow.hidden && under.value !== '';
  }
  under.addEventListener('change', () => { showCategory(); if (!newLabel.hidden) newLabel.focus(); });
  const dateBox = h('div', {},
    h('label', { class: 'stack', for: 'fact-when' }, h('span', { class: 'sub' }, 'Dato, hvis der er en'), when),
    whenNote, yearlyRow);

  // Person: foreslå dem fra noten først.
  const picker = h('div', { class: 'picker' });
  const inNote = note ? [...new Set(findMentions(note.text, people()).map(m => m.person))] : [];
  function showPicker(searching = !person) {
    if (!searching) {
      picker.replaceChildren(h('button', {
        type: 'button', class: 'chip', 'aria-label': `${person.name}. Skift person`,
        onclick: () => { showPicker(true); picker.querySelector('input').focus(); },
      }, avatar(person), person.name, h('span', { class: 'sub' }, 'Skift')));
      return;
    }
    const input = h('input', {
      placeholder: 'Navn', 'aria-label': 'Person', autocapitalize: 'words', autocomplete: 'off', spellcheck: 'false',
    });
    const options = h('div', { class: 'chips' });
    const pick = p => { person = p; error.textContent = ''; showPicker(false); };
    const list = () => {
      const q = cleanName(input.value);
      const f = q.toLocaleLowerCase('da');
      const found = q
        ? people().filter(p => p.name.toLocaleLowerCase('da').split(' ').some((_, i, w) => w.slice(i).join(' ').startsWith(f)))
        : inNote.length ? inNote : people().slice(0, 8);
      options.replaceChildren(
        ...found.slice(0, 8).map(p => h('button', { type: 'button', class: 'chip', onclick: () => pick(p) }, avatar(p), p.name)),
        ...(q && !people().some(p => sameName(p.name, q))
          ? [h('button', { type: 'button', class: 'chip loose', onclick: () => pick(addPerson(q)) }, icon('plus'), `Opret ${q}`)] : []));
    };
    input.addEventListener('input', list);
    picker.replaceChildren(input, options);
    list();
  }

  function submit() {
    const value = (kind === 'citat' ? body.value.replace(QUOTES, '') : body.value).trim();
    const d = readWhen();
    if (!person) {
      const typed = cleanName(picker.querySelector('input')?.value ?? '');
      person = typed ? people().find(p => sameName(p.name, typed)) ?? null : null;
    }
    error.textContent = !value ? 'Skriv, hvad du vil huske.'
      : !person ? 'Vælg eller opret en person.'
        : !dateBox.hidden && when.value.trim() && !d ? 'Datoen kan ikke læses. Skriv fx 14. marts, eller lad feltet være tomt.' : '';
    const label = underRow.hidden ? '' : under.value === NEW ? newLabel.value.trim() : under.value;
    if (!error.textContent && !underRow.hidden && under.value === NEW && !label) error.textContent = 'Giv kategorien et navn.';
    if (error.textContent) return;
    if (label) {
      dialog.close();
      onSaveField(person, label, value);
      return;
    }
    const next = { ...(fact ?? { id: newId(), createdAt: Date.now() }), kind, text: value };
    delete next.date;
    delete next.yearly;
    if (d) Object.assign(next, { date: d.date, yearly: yearly.checked && d.date.length === 10 });
    if (note && !fact) Object.assign(next, { noteId: note.id, noteDate: note.date });
    dialog.close();
    onSave(person, next, oldPerson);
  }

  const dialog = h('dialog', { class: 'sheet', 'aria-label': fact ? 'Ret' : 'Gem på en person' },
    h('form', { onsubmit: e => { e.preventDefault(); submit(); } },
      h('div', { class: 'sheet-bar' },
        h('button', { type: 'button', onclick: () => dialog.close() }, 'Annullér'),
        h('button', { type: 'submit', class: 'strong' }, 'Gem')),
      error,
      picker, kinds,
      h('label', { class: 'stack', for: 'fact-text' }, h('span', { class: 'sub' }, 'Hvad vil du huske?'), body),
      underRow, dateBox,
      onDelete && h('button', {
        type: 'button', class: 'plain danger', onclick: () => { dialog.close(); onDelete(); },
      }, icon('trash'), 'Slet')));
  dialog.addEventListener('close', () => dialog.remove());
  showPicker();
  showWhen();
  showCategory();
  document.body.append(dialog);
  dialog.showModal();
  if (!body.value) body.focus();
  else document.activeElement?.blur();
}
