import * as store from './store.js';
import {
  countdown, dateText, findDate, localISO, longDay, monthTitle, relativeDay, soon, upcoming,
} from './dates.js';
import {
  addToField, categories, entries, inline, missing, prune, renameLabel, sameLabel,
} from './categories.js';
import { exportFiles, merge, readBackup, zip } from './backup.js';
import { KINDS, openFactSheet } from './factsheet.js';
import { connections, options, plain } from './relations.js';
import { hits, searchNotes, searchPeople, snippet, terms } from './search.js';
import { findStrangers, linkSpoken } from './speech.js';
import { avatar, h, icon, newId, toast } from './ui.js';
import {
  cleanName, findMentions, findUnlinked, renameInText, sameName, suggest,
} from './mentions.js';

const { notes, people } = store;
const app = document.getElementById('app');
const INKS = 8;
const DEFAULT_FIELDS = ['Relation', 'Fødselsdag', 'Partner', 'Børn', 'Studie eller arbejde', 'Kan lide'];

// ---------- Hjælpere ----------

const sortedPeople = () => [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'da'));
const sortedNotes = () => [...notes.values()]
  .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
const findByName = name => [...people.values()].find(p => sameName(p.name, name));

/** Tekst med navne i personens egen farve. Den samlede tekst er tegn for tegn den samme som i noten. */
function richText(text, asLinks, find = []) {
  const out = document.createDocumentFragment();
  let pos = 0;
  const plain = (from, to) => {
    for (const [s, e] of hits(text.slice(from, to), find)) {
      const start = Math.max(from, pos);
      out.append(text.slice(start, from + s), h('mark', {}, text.slice(from + s, from + e)));
      pos = from + e;
    }
    out.append(text.slice(Math.max(from, pos), to));
  };
  for (const m of findMentions(text, people.values())) {
    const label = text.slice(m.start, m.end);
    plain(pos, m.start);
    out.append(asLinks
      ? h('a', { class: `mention ink${m.person.ink}`, href: `#/person/${m.person.id}` }, label)
      : h('span', { class: `mention ink${m.person.ink}` }, label));
    pos = m.end;
  }
  plain(pos, text.length);
  return out;
}

const saveFailed = err => {
  console.error(err);
  app.querySelector('.alert')?.remove();
  app.prepend(h('p', { class: 'alert', role: 'alert' },
    'Din seneste ændring blev ikke gemt. Kopiér teksten, luk appen helt, og åbn den igen. Tjek også, om telefonen mangler plads.'));
};

// ---------- Data ----------

const newNote = (text = '') => ({ id: newId(), date: localISO(), text, createdAt: Date.now(), updatedAt: 0 });

function draftPerson(name = '') {
  const used = Array(INKS).fill(0);
  for (const p of people.values()) used[p.ink]++;
  return {
    id: newId(), name, ink: used.indexOf(Math.min(...used)), createdAt: Date.now(), updatedAt: 0,
    fields: DEFAULT_FIELDS.map(label => ({ id: newId(), label, value: '' })), facts: [],
  };
}

function addPerson(name) {
  const existing = findByName(name);
  if (existing) return existing;
  const p = draftPerson(name[0].toLocaleUpperCase('da') + name.slice(1));
  store.save('people', p);
  return p;
}

function openFact(opts) {
  openFactSheet({
    ...opts,
    people: sortedPeople,
    addPerson,
    fieldNames: [...DEFAULT_FIELDS, ...categories(people.values()).filter(l => !DEFAULT_FIELDS.some(d => sameLabel(d, l)))],
    onSaveField: (person, label, value) => {
      const known = findByName(value);
      addToField(person, label, known && known !== person ? `@${known.name}` : value, newId());
      store.save('people', person);
      refresh();
      toast(`Gemt under ${label} på ${person.name}.`, shown === `/person/${person.id}` ? null
        : { label: 'Se kort', run: () => go(`/person/${person.id}`) });
    },
    onSave: (person, fact, oldPerson) => {
      if (opts.fact && oldPerson && oldPerson !== person) {
        oldPerson.facts = oldPerson.facts.filter(f => f.id !== fact.id);
        store.save('people', oldPerson);
      }
      const at = person.facts.findIndex(f => f.id === fact.id);
      if (at < 0) person.facts.push(fact);
      else person.facts[at] = fact;
      store.save('people', person);
      refresh();
      toast(`Gemt på ${person.name}.`, shown === `/person/${person.id}` ? null
        : { label: 'Se kort', run: () => go(`/person/${person.id}`) });
    },
    onDelete: opts.fact && (() => {
      const { person, fact } = opts;
      const at = person.facts.findIndex(f => f.id === fact.id);
      person.facts.splice(at, 1);
      store.save('people', person);
      refresh();
      toast(`${KINDS[fact.kind]} er slettet.`, {
        label: 'Fortryd',
        run: () => { person.facts.splice(at, 0, fact); store.save('people', person); refresh(); },
      });
    }),
  });
}

function deleteWithUndo(kind, row, message, parent) {
  store.remove(kind, row.id);
  goUp(parent);
  toast(message, { label: 'Fortryd', run: () => { store.save(kind, row); render(); } });
}

// ---------- Navigation ----------
// Siden skiftes i samme kald som trykket. Ellers åbner iOS ikke tastaturet i en ny note.

let leave = () => {};
let depth = history.state?.depth ?? 0;
let drafts = {};
const scrollAt = {};

function go(path, opts) {
  rememberScroll();
  history.pushState({ depth: ++depth }, '', `#${path}`);
  render(opts);
}
function swap(path) {
  history.replaceState({ depth }, '', `#${path}`);
  render();
}
/** Tilbage til forrige skærm, eller til listen hvis appen blev åbnet direkte her. */
function goUp(parent) {
  if (depth > 0) history.back();
  else swap(parent);
}
const route = () => location.hash.replace(/^#/, '') || '/noter';
let shown;
function rememberScroll() {
  const s = app.querySelector('.scroll');
  if (s && shown) scrollAt[shown] = s.scrollTop;
}

addEventListener('popstate', () => {
  rememberScroll();
  depth = history.state?.depth ?? 0;
  render();
});

app.addEventListener('click', e => {
  const a = e.target.closest('a[href^="#/"]');
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  const path = a.getAttribute('href').slice(1);
  if (a.closest('.tabs')) swap(path);
  else go(path);
});

/** Tegn skærmen igen uden at flytte læserens plads. */
function refresh() {
  rememberScroll();
  render();
}

function render(opts = {}) {
  document.querySelectorAll('dialog').forEach(d => d.close());
  leave();
  leave = () => {};
  const path = route();
  const [, name, id] = path.split('/');
  const note = notes.get(id) ?? drafts[id];
  const person = people.get(id) ?? drafts[id];
  let view;
  if (name === 'note' && note) view = noteView(note, opts);
  else if (name === 'person' && person) view = personView(person);
  else if (name === 'personer') view = peopleList();
  else if (name === 'kommende') view = datesView();
  else if (name === 'kopi') view = backupView();
  else {
    if (path !== '/noter') history.replaceState({ depth }, '', '#/noter');
    view = noteList();
  }
  app.replaceChildren(view.el);
  shown = route();
  app.querySelector('.scroll').scrollTop = scrollAt[shown] ?? 0;
  view.ready?.();
}

function tabs(current) {
  const tab = (id, label, ic) => h('a', {
    href: `#/${id}`, 'aria-current': current === id ? 'page' : null,
  }, icon(ic), label);
  const [label, run] = {
    noter: ['Ny note', () => startNote()],
    personer: ['Ny person', startPerson],
    kommende: ['Ny dato', () => openFact({ kind: 'begivenhed' })],
  }[current];
  return h('nav', { class: 'tabs', 'aria-label': 'Hovedmenu' },
    tab('noter', 'Noter', 'note'), tab('personer', 'Personer', 'people'), tab('kommende', 'Kommende', 'dates'),
    h('button', { type: 'button', class: 'new', 'aria-label': label, onclick: run }, icon('plus'), h('span', {}, label)));
}

function startNote(text) {
  const n = newNote(text);
  drafts = { [n.id]: n };
  go(`/note/${n.id}`, { edit: true });
}
function startPerson() {
  const p = draftPerson();
  drafts = { [p.id]: p };
  go(`/person/${p.id}`);
}

const backBar = (parent, ...actions) => h('header', { class: 'bar' },
  h('button', { type: 'button', class: 'back', onclick: () => goUp(parent) }, icon('back'), 'Tilbage'),
  h('div', { class: 'actions' }, actions));

// ---------- Noter ----------

const isIOS = /iPhone|iPad|iPod/.test(navigator.userAgent);
const isInstalled = navigator.standalone || matchMedia('(display-mode: standalone)').matches;

/** Navne som små links med ansigt, resten som tekst: "Ida (4 år)". */
function personText(text) {
  const out = document.createDocumentFragment();
  let pos = 0;
  for (const m of findMentions(text, people.values())) {
    out.append(text.slice(pos, m.start), h('a', { class: `person-link ink${m.person.ink}`, href: `#/person/${m.person.id}` },
      avatar(m.person), text.slice(m.start + 1, m.end)));
    pos = m.end;
  }
  out.append(text.slice(pos));
  return out;
}

let query = '';

/** Søgefelt øverst på en liste. Mens der søges, erstatter resultaterne listen. */
function searchable(list) {
  const results = h('div', { class: 'results', 'aria-live': 'polite' });
  const input = h('input', {
    type: 'search', placeholder: 'Søg i noter og personer', 'aria-label': 'Søg i noter og personer',
    autocomplete: 'off', autocapitalize: 'none', enterkeyhint: 'search',
  });
  input.value = query;
  function show() {
    query = input.value;
    const ts = terms(query);
    list.hidden = ts.length > 0;
    results.hidden = !ts.length;
    if (!ts.length) return;
    const who = searchPeople(people.values(), ts);
    const what = searchNotes(sortedNotes(), ts, longDay);
    results.replaceChildren(...[
      who.length && h('section', { class: 'day' }, h('h2', {}, 'Personer'),
        h('ul', {}, who.map(({ person: p, why }) => personRow(p, why && richText(why, false, ts))))),
      what.length && h('section', { class: 'day' }, h('h2', {}, 'Noter'),
        h('ul', {}, what.map(n => noteRow(n, ts)))),
      !who.length && !what.length && h('p', { class: 'none' }, `Intet fundet om »${query.trim()}«.`),
    ].filter(Boolean));
  }
  input.addEventListener('input', show);
  input.addEventListener('keydown', e => { if (e.key === 'Enter') input.blur(); });
  show();
  return [h('label', { class: 'search' }, icon('search'), input), results, list];
}

const noteRow = (n, ts) => h('li', {}, h('a', { class: 'row', href: `#/note/${n.id}` },
  ts && h('span', { class: 'sub' }, relativeDay(n.date)),
  h('span', { class: 'preview' }, richText(ts ? snippet(n.text.trim(), ts) : n.text.trim(), false, ts))));

const personRow = (p, sub) => h('li', {}, h('a', { class: 'row person', href: `#/person/${p.id}` }, avatar(p),
  h('span', { class: 'who' }, h('strong', {}, p.name), sub && h('span', { class: 'sub' }, sub))));

const dateRow = x => h('li', {}, h('a', { class: 'row person', href: `#/person/${x.person.id}` }, avatar(x.person),
  h('span', { class: 'who' }, h('strong', {}, x.person.name), h('span', { class: 'what' }, x.text)),
  h('span', { class: 'when' }, h('span', {}, dateText(x.date).replace(/ \d{4}$/, '')),
    h('span', { class: 'sub' }, countdown(x.date)))));

function noteList() {
  const list = sortedNotes();
  const days = new Map();
  for (const n of list) days.set(n.date, [...(days.get(n.date) ?? []), n]);
  const near = soon(upcoming(people.values()));
  return {
    el: h('main', { class: 'view' },
      h('div', { class: 'scroll' },
        h('div', { class: 'top' }, h('h1', { class: 'title' }, 'Noter'),
          h('a', { class: 'tool', href: '#/kopi', 'aria-label': 'Sikkerhedskopi' }, icon('safe'))),
        isIOS && !isInstalled && h('p', { class: 'hint' },
          h('strong', {}, 'Læg Notesbog på hjemmeskærmen, før du skriver. '),
          'Tryk på Del og derefter Føj til hjemmeskærm. Noter, du skriver her i browseren, følger ikke med over i appen.'),
        !list.length && !people.size
          ? h('div', { class: 'empty' },
            h('p', { class: 'big' }, 'Hvem har du talt med i dag?'),
            h('p', {}, 'Skriv en note, og sæt @ foran et navn. Så samler Notesbog alt om personen ét sted.'),
            h('a', { class: 'plain', href: '#/kopi' }, 'Hent noter fra en kopi'))
          : searchable(h('div', {},
            backupHint(),
            near.length > 0 && h('section', { class: 'day near' }, h('h2', {}, 'Snart'), h('ul', {}, near.map(dateRow))),
            [...days].map(([date, items]) => h('section', { class: 'day' },
              h('h2', {}, relativeDay(date)), h('ul', {}, items.map(n => noteRow(n)))))))),
      tabs('noter')),
  };
}

function noteView(note, { edit }) {
  let text = note.text;
  const read = h('div', { class: 'text read' });
  const area = h('textarea', {
    class: 'text', 'aria-label': 'Notens tekst', rows: 1, autocapitalize: 'sentences',
    placeholder: 'Skriv, eller tryk på mikrofonen på tastaturet og tal. Kendte navne kobles af sig selv, når du er færdig.', hidden: true,
  });
  area.value = text;
  const heading = h('h1', {}, longDay(note.date));
  const date = h('input', { type: 'date', value: note.date, 'aria-label': 'Notens dato' });
  const chips = h('div', { class: 'chips' });
  const helper = h('div', { class: 'helper', hidden: true });
  const done = h('button', { type: 'button', class: 'strong', hidden: true, onclick: () => area.blur() }, 'Færdig');
  const scroll = h('div', { class: 'scroll' },
    h('label', { class: 'date' }, heading, date), read, area, chips);

  function persist() {
    text = note.text = area.value;
    delete drafts[note.id];
    store.save('notes', note);
  }
  function grow() {
    const top = scroll.scrollTop;
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight}px`;
    scroll.scrollTop = top;
  }
  function showRead() {
    read.replaceChildren(text ? richText(text, true) : h('span', { class: 'placeholder' }, area.placeholder));
  }

  let chipKey;
  function showChips() {
    const linked = [...new Set(findMentions(text, people.values()).map(m => m.person))];
    // Under skrivning vises forslagene lige over tastaturet i stedet.
    const loose = area.hidden ? findUnlinked(text, people.values()) : [];
    const strangers = area.hidden ? findStrangers(text, [...people.values()]) : [];
    const canSave = area.hidden && !!text.trim();
    const key = JSON.stringify([linked.map(p => p.id), loose.map(l => l.person.id), strangers.map(x => x.name), canSave]);
    if (key === chipKey) return;
    chipKey = key;
    chips.replaceChildren(
      ...linked.map(p => h('a', { class: 'chip', href: `#/person/${p.id}` }, avatar(p), p.name)),
      ...loose.map(({ person: p }) => h('button', {
        type: 'button', class: 'chip loose', onmousedown: e => e.preventDefault(), onclick: () => link(p),
      }, icon('plus'), `Knyt til ${p.name}`)),
      ...strangers.map(x => h('button', {
        type: 'button', class: 'chip loose', onclick: () => createStranger(x.name),
      }, icon('plus'), `Opret ${x.name}`)),
      ...(canSave ? [h('button', {
        type: 'button', class: 'chip loose', onclick: () => openFact({ person: linked.length === 1 ? linked[0] : null, note }),
      }, icon('plus'), 'Gem fakta eller citat')] : []));
  }
  function link(p) {
    const hit = findUnlinked(text, people.values()).find(l => l.person.id === p.id);
    if (hit) replace(hit.start, hit.end, `@${p.name}`);
  }

  function createStranger(name) {
    const hit = findStrangers(text, [...people.values()]).find(x => x.name === name);
    if (hit) replace(hit.start, hit.end, `@${addPerson(name).name}`);
  }
  /**
   * Kobl navne fra diktering. Det sker først, når man er færdig, for iOS afbryder
   * dikteringen, hvis teksten ændres undervejs.
   */
  function linkNames() {
    if (note.manual || !text.trim() || drafts[note.id]) return;
    const before = text;
    const result = linkSpoken(text, () => [...people.values()], addPerson);
    if (result.text === before) return;
    area.value = result.text;
    persist();
    toast(`Koblet til ${new Intl.ListFormat('da').format(result.linked.map(p => p.name))}.`, {
      label: 'Fortryd',
      run: () => {
        if (note.text !== result.text) { toast('Noten er ændret siden, så koblingen kan ikke fortrydes.'); return; }
        note.text = before;
        note.manual = true; // noten kobles ikke af sig selv igen
        store.save('notes', note);
        for (const p of result.created) store.remove('people', p.id);
        refresh();
      },
    });
  }

  /** Udskift et stykke tekst, og behold markøren samme sted i forhold til resten. */
  function replace(start, end, insert, caretAfter) {
    const caret = area.selectionStart;
    const shift = insert.length - (end - start);
    area.value = area.value.slice(0, start) + insert + area.value.slice(end);
    const at = caretAfter ?? (caret >= end ? caret + shift : Math.min(caret, start));
    persist();
    if (!area.hidden) {
      area.focus();
      area.setSelectionRange(at, at);
      grow();
      showHelper();
    } else showRead();
    showChips();
  }
  function choose(s, p) {
    const rest = area.value.slice(s.end);
    // Ét mellemrum efter navnet, uden at lave to, hvis der allerede er et.
    const spaced = /^\s/.test(rest);
    const insert = `@${p.name}${spaced || /^[,.!?;:]/.test(rest) ? '' : ' '}`;
    replace(s.start, s.end, insert, s.start + p.name.length + 1 + (spaced && rest[0] !== '\n' || insert.endsWith(' ') ? 1 : 0));
  }

  // ---------- Markeret tekst → gem på en person ----------
  let saving = false; // viser bjælken lige nu knapper til den markerede tekst?
  let selectionTimer;
  function selected() {
    if (!area.hidden) {
      return document.activeElement === area && area.selectionEnd > area.selectionStart
        ? [area.selectionStart, area.selectionEnd] : null;
    }
    const sel = getSelection();
    if (sel.isCollapsed || !sel.rangeCount) return null;
    const r = sel.getRangeAt(0);
    if (!read.contains(r.startContainer) || !read.contains(r.endContainer) || !text) return null;
    const before = document.createRange();
    before.setStart(read, 0);
    before.setEnd(r.startContainer, r.startOffset);
    const start = before.toString().length;
    return [start, start + r.toString().length];
  }
  function showSaving([start, end]) {
    saving = true;
    const lineStart = text.lastIndexOf('\n', start - 1) + 1;
    const lineEnd = (text.indexOf('\n', end) + 1 || text.length + 1) - 1;
    const all = findMentions(text, people.values());
    const within = (a, b) => all.filter(m => m.start < b && m.end > a).map(m => m.person);
    const who = [...new Set([...within(start, end), ...within(lineStart, lineEnd), ...all.map(m => m.person)])];
    const quote = text.slice(start, end);
    const button = (p, label) => h('button', {
      type: 'button', class: 'pick', onmousedown: e => e.preventDefault(),
      onclick: () => {
        clearTimeout(selectionTimer);
        area.blur();
        getSelection().removeAllRanges();
        openFact({ person: p, text: quote, note });
      },
    }, p ? avatar(p) : icon('plus'), label);
    helper.hidden = false;
    helper.replaceChildren(...who.slice(0, 5).map(p => button(p, `Gem på ${p.name}`)),
      button(null, who.length ? 'En anden' : 'Gem på en person'));
    helper.scrollLeft = 0;
  }

  function showHelper() {
    saving = false;
    helper.hidden = area.hidden;
    if (area.hidden) return;
    const s = area.selectionStart === area.selectionEnd
      ? suggest(area.value, area.selectionStart, people.values()) : null;
    const keep = { type: 'button', onmousedown: e => e.preventDefault() };
    helper.replaceChildren(...(s ? [
      ...s.matches.map(p => h('button', { ...keep, class: 'pick', onclick: () => choose(s, p) }, avatar(p), p.name)),
      s.create && h('button', { ...keep, class: 'pick', onclick: () => choose(s, addPerson(s.create)) },
        icon('plus'), `Opret ${s.create}`),
    ].filter(Boolean) : [
      ...findUnlinked(area.value, people.values()).map(({ person: p }) => h('button', {
        ...keep, class: 'pick', onclick: () => link(p),
      }, avatar(p), `Knyt til ${p.name}`)),
      h('button', { ...keep, class: 'pick', onclick: insertAt }, h('span', { class: 'at', 'aria-hidden': 'true' }, '@'), 'Nævn en person'),
    ]));
    helper.scrollLeft = 0;
  }
  function insertAt() {
    const at = area.selectionStart;
    const lead = at > 0 && !/\s/.test(area.value[at - 1]) ? ' @' : '@';
    replace(at, area.selectionEnd, lead, at + lead.length);
  }

  let closed = false;
  function startEdit(offset) {
    area.hidden = false;
    read.hidden = true;
    done.hidden = false;
    showChips();
    grow();
    area.focus({ preventScroll: offset != null });
    const at = offset ?? area.value.length;
    area.setSelectionRange(at, at);
    showHelper();
  }
  function stopEdit() {
    if (closed || area.hidden) return;
    linkNames();
    showRead();
    read.hidden = false;
    area.hidden = true;
    done.hidden = true;
    showChips();
    showHelper();
  }

  area.addEventListener('input', () => { persist(); grow(); showChips(); showHelper(); });
  area.addEventListener('blur', () => {
    // Skifter brugeren blot til en anden app, skal noten stå klar til at skrive videre i.
    if (document.hasFocus()) stopEdit();
  });
  const onSelection = () => {
    clearTimeout(selectionTimer);
    const sel = selected();
    if (sel) showSaving(sel);
    // iOS fjerner markeringen, når man rammer knappen. Vent, så trykket når frem.
    else if (saving) selectionTimer = setTimeout(showHelper, 400);
    else if (document.activeElement === area) showHelper();
  };
  document.addEventListener('selectionchange', onSelection);

  read.addEventListener('click', e => {
    if (e.target.closest('a') || !getSelection().isCollapsed) return;
    startEdit(offsetAt(read, e, text.length));
  });
  date.addEventListener('change', () => {
    if (!date.value) { date.value = note.date; return; }
    note.date = date.value;
    heading.textContent = longDay(note.date);
    if (!drafts[note.id]) store.save('notes', note);
  });

  showRead();
  showChips();
  leave = () => {
    clearTimeout(selectionTimer);
    document.removeEventListener('selectionchange', onSelection);
    if (!area.hidden && notes.has(note.id)) linkNames();
    closed = true;
    if (!drafts[note.id] && notes.has(note.id) && !note.text.trim()) store.remove('notes', note.id);
  };

  return {
    el: h('main', { class: 'view' },
      backBar('/noter', done, h('button', {
        type: 'button', 'aria-label': 'Slet note',
        onclick: () => (notes.has(note.id) && note.text.trim()
          ? deleteWithUndo('notes', note, 'Noten er slettet.', '/noter') : goUp('/noter')),
      }, icon('trash'))),
      scroll, helper),
    ready: () => { if (edit) startEdit(); },
  };
}

/** Hvor i teksten blev der trykket? */
function offsetAt(root, e, fallback) {
  let node, offset;
  if (document.caretPositionFromPoint) {
    const p = document.caretPositionFromPoint(e.clientX, e.clientY);
    node = p?.offsetNode; offset = p?.offset;
  } else {
    const r = document.caretRangeFromPoint?.(e.clientX, e.clientY);
    node = r?.startContainer; offset = r?.startOffset;
  }
  if (!node || !root.contains(node) || root.querySelector('.placeholder')) return fallback;
  const range = document.createRange();
  range.setStart(root, 0);
  range.setEnd(node, offset);
  return Math.min(range.toString().length, fallback);
}

// ---------- Personliste ----------

function peopleList() {
  const list = sortedPeople();
  const about = p => {
    const f = p.fields.find(x => x.value.trim());
    return f ? (f.label === 'Relation' ? inline(f.value) : `${f.label}: ${inline(f.value)}`) : p.facts[0]?.text;
  };
  return {
    el: h('main', { class: 'view' },
      h('div', { class: 'scroll' },
        h('h1', { class: 'title' }, 'Personer'),
        list.length
          ? searchable(h('ul', {}, list.map(p => personRow(p, about(p) && plain(about(p), people.values())))))
          : h('div', { class: 'empty' },
            h('p', { class: 'big' }, 'Ingen personer endnu'),
            h('p', {}, 'De dukker op her, når du skriver @ og et navn i en note. Du kan også oprette dem selv.'))),
      tabs('personer')),
  };
}

// ---------- Kommende datoer ----------

function datesView() {
  const months = new Map();
  for (const x of upcoming(people.values())) {
    const m = x.date.slice(0, 7);
    months.set(m, [...(months.get(m) ?? []), x]);
  }
  return {
    el: h('main', { class: 'view' },
      h('div', { class: 'scroll' },
        h('h1', { class: 'title' }, 'Kommende'),
        !months.size && h('div', { class: 'empty' },
          h('p', { class: 'big' }, 'Ingen datoer det næste år'),
          h('p', {}, 'Udfyld en fødselsdag på et personkort, eller gem en begivenhed med en dato. Så står den her.')),
        [...months].map(([m, items]) => h('section', { class: 'day dates' },
          h('h2', {}, monthTitle(m)), h('ul', {}, items.map(dateRow))))),
      tabs('kommende')),
  };
}

// ---------- Sikkerhedskopi ----------

const COPY_KEY = 'notesbog-kopi';
const DAY = 864e5;
const copyInfo = () => { try { return JSON.parse(localStorage.getItem(COPY_KEY)) ?? {}; } catch { return {}; } };
const setCopyInfo = patch => {
  try { localStorage.setItem(COPY_KEY, JSON.stringify({ ...copyInfo(), ...patch })); } catch { /* Kun en påmindelse. */ }
};
const newest = () => Math.max(0, ...[...notes.values(), ...people.values()].map(x => x.updatedAt));

function backupHint() {
  const { at = 0, snooze = 0 } = copyInfo();
  const oldest = Math.min(...[...notes.values()].map(n => n.createdAt));
  const due = notes.size > 0 && newest() > at && Date.now() - (at || oldest) > (at ? 7 : 1) * DAY;
  if (!due || Date.now() < snooze) return null;
  const box = h('div', { class: 'hint' },
    h('p', {}, h('strong', {}, at ? 'Det er over en uge siden, du gemte en kopi. ' : 'Du har ingen kopi af dine noter. '),
      'De findes kun på denne telefon.'),
    h('div', { class: 'hint-actions' },
      h('button', { type: 'button', class: 'strong', onclick: async () => { if (await saveCopy()) box.remove(); } }, 'Gem kopi'),
      h('button', { type: 'button', onclick: () => { setCopyInfo({ snooze: Date.now() + 2 * DAY }); box.remove(); } }, 'Senere')));
  return box;
}

async function saveCopy() {
  const now = new Date();
  const name = `Notesbog ${localISO(now)}.zip`;
  const blob = zip(exportFiles([...notes.values()], sortedPeople(), now), now);
  const file = new File([blob], name, { type: 'application/zip' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (err) {
      if (err.name !== 'AbortError') {
        console.error(err);
        toast('Kopien blev ikke gemt. Prøv igen.');
      }
      return false;
    }
  } else {
    const a = h('a', { href: URL.createObjectURL(blob), download: name });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
  setCopyInfo({ at: now.getTime() });
  toast('Kopien er lavet.');
  return true;
}

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const amount = (n, p) => `${count(n, 'note', 'noter')} og ${count(p, 'person', 'personer')}`;

function backupView() {
  const status = h('p', {});
  const showStatus = () => {
    const { at } = copyInfo();
    status.textContent = !at ? 'Du har ikke gemt en kopi endnu.'
      : `Seneste kopi: ${relativeDay(localISO(new Date(at))).toLowerCase()}.${newest() > at ? ' Du har ændret noget siden.' : ' Alt er med.'}`;
  };
  showStatus();
  const preview = h('div', { 'aria-live': 'polite' });
  const pick = h('input', { type: 'file', class: 'file', 'aria-label': 'Vælg en kopi' });
  pick.addEventListener('change', async () => {
    const [file] = pick.files;
    pick.value = '';
    if (!file) return;
    try {
      const copy = await readBackup(file);
      const day = new Date(copy.savedAt);
      preview.replaceChildren(h('div', { class: 'hint' },
        h('p', {}, h('strong', {}, `Kopi${Number.isNaN(+day) ? '' : ` fra ${dateText(localISO(day))}`}: ${amount(copy.notes.length, copy.people.length)}. `),
          'Det lægges sammen med det, du har nu. Intet på telefonen slettes, og den nyeste udgave af en note vinder.'),
        h('div', { class: 'hint-actions' },
          h('button', { type: 'button', class: 'strong', onclick: () => restore(copy) }, 'Gendan'),
          h('button', { type: 'button', onclick: () => preview.replaceChildren() }, 'Annullér'))));
    } catch (err) {
      console.error(err);
      preview.replaceChildren(h('p', { class: 'error' },
        'Filen er ikke en kopi fra Notesbog. Vælg en fil, der hedder Notesbog og en dato.'));
    }
  });
  async function restore(copy) {
    const rows = merge(copy, notes.values(), people.values());
    try {
      await store.saveAll(rows);
    } catch (err) {
      console.error(err);
      preview.replaceChildren(h('p', { class: 'error' }, 'Kopien kunne ikke hentes, og intet er ændret. Tjek, om telefonen mangler plads.'));
      return;
    }
    preview.replaceChildren();
    showStatus();
    toast(rows.notes.length + rows.people.length ? `Hentet: ${amount(rows.notes.length, rows.people.length)}.` : 'Du havde allerede det hele.');
  }
  return {
    el: h('main', { class: 'view' }, backBar('/noter'),
      h('div', { class: 'scroll page' },
        h('h1', { class: 'title' }, 'Sikkerhedskopi'),
        h('p', {}, 'Dine noter findes kun på denne telefon. Gem en kopi et sted, du stoler på, så du ikke mister dem.'),
        status,
        h('button', { type: 'button', class: 'main', onclick: async () => { await saveCopy(); showStatus(); } }, 'Gem kopi'),
        h('p', { class: 'sub' }, 'Vælg Arkiver i delemenuen, og derefter iCloud Drive. Kopien er ikke låst med kode. Den indeholder også dine noter som Markdown-filer, der kan åbnes i Obsidian.'),
        h('h2', {}, 'Gendan fra en kopi'),
        h('p', {}, 'Brug den på en ny telefon, eller hvis du har slettet appen.'),
        h('label', { class: 'plain filepick' }, pick, 'Vælg en kopi'),
        preview)),
  };
}

// ---------- Personkort ----------

function autoGrow(area) {
  area.style.height = 'auto';
  area.style.height = `${area.scrollHeight}px`;
}

function personView(person) {
  const name = h('input', {
    class: 'name', 'aria-label': 'Navn', placeholder: 'Navn', autocapitalize: 'words',
    autocomplete: 'off', spellcheck: 'false', enterkeyhint: 'done', 'aria-describedby': 'name-error',
  });
  name.value = person.name;
  const error = h('p', { class: 'error', id: 'name-error', role: 'alert' });
  const badge = h('div', { class: 'badge' }, avatar(person));

  const touch = () => { if (people.has(person.id)) store.save('people', person); };

  function setName(next) {
    if (people.has(person.id)) {
      for (const n of [...notes.values()]) {
        const t = renameInText(n.text, person, next, people.values());
        if (t !== n.text) { n.text = t; store.save('notes', n); }
      }
      // Andre personer kan pege på denne i deres felter.
      for (const p of people.values()) {
        let changed = false;
        for (const f of p.fields) {
          const t = renameInText(f.value, person, next, people.values());
          if (t !== f.value) { f.value = t; changed = true; }
        }
        if (changed && p !== person) store.save('people', p);
      }
    }
    person.name = next;
    delete drafts[person.id];
    store.save('people', person);
  }
  function commitName() {
    const next = cleanName(name.value);
    error.textContent = '';
    if (next === person.name || (!next && !person.name)) { name.value = person.name; return; }
    const other = next && findByName(next);
    if (!next) error.textContent = 'En person skal have et navn.';
    else if (other && other.id !== person.id) error.textContent = `${other.name} findes allerede. Tilføj fx et efternavn.`;
    else {
      setName(next);
      badge.replaceChildren(avatar(person));
      showTimeline();
      about.disabled = addFact.disabled = false;
      about.lastChild.textContent = `Ny note om ${person.name}`;
    }
    if (!next) name.value = person.name;
  }
  name.addEventListener('change', commitName);
  name.addEventListener('keydown', e => { if (e.key === 'Enter') name.blur(); });

  const fieldsEl = h('div', { class: 'fields' });
  /** Punkterne i et felt. Retur eller + giver et nyt punkt, og tomme punkter forsvinder igen. */
  function entryList(f, placeholder, single) {
    const list = h('div', { class: 'entries' });
    const picks = h('div', { class: 'chips picks', hidden: true });
    const areas = () => [...list.querySelectorAll('textarea')];
    const more = !single && h('button', {
      type: 'button', class: 'more', onmousedown: e => e.preventDefault(),
      onclick: () => (areas().find(a => !a.value.trim()) ?? add('')).focus(),
    }, icon('plus'));
    const rename = () => {
      const name = f.label || 'Indhold';
      areas().forEach(a => a.setAttribute('aria-label', name));
      if (more) more.setAttribute('aria-label', `Tilføj endnu et punkt under ${name}`);
    };
    const sync = () => {
      f.value = areas().map(a => a.value).filter(v => v.trim()).join('\n');
      if (more) more.hidden = !f.value;
      touch();
    };
    function add(value, after) {
      const area = h('textarea', { rows: 1, placeholder, enterkeyhint: single ? 'done' : 'enter' });
      area.value = value;
      // Et punkt med en forbindelse vises som et link, indtil man retter i det.
      const view = h('div', { class: 'linked', hidden: true });
      const entry = h('div', { class: 'entry' }, area, view);
      const showView = () => {
        const link = !single && document.activeElement !== area && findMentions(area.value, people.values()).length > 0;
        view.hidden = !link;
        area.hidden = link;
        if (link) view.replaceChildren(personText(area.value));
        else if (list.isConnected) autoGrow(area);
      };
      const edit = () => {
        area.hidden = false;
        view.hidden = true;
        autoGrow(area);
        area.focus();
      };
      area.edit = edit;
      view.addEventListener('click', e => {
        if (!e.target.closest('a')) edit();
      });
      const showOptions = () => {
        const found = single || document.activeElement !== area ? []
          : options(area.value, area.selectionStart, f.label, sortedPeople(), person);
        picks.hidden = !found.length;
        picks.replaceChildren(...found.map(o => h('button', {
          type: 'button', class: 'chip', onmousedown: e => e.preventDefault(),
          onclick: () => {
            const other = o.person ?? addPerson(o.create);
            area.value = `${area.value.slice(0, o.start)}@${other.name}${area.value.slice(o.end)}`.trim();
            sync();
            area.blur();
            showView();
            picks.hidden = true;
          },
        }, o.person ? avatar(o.person) : icon('plus'), o.person ? o.person.name : `Opret ${o.create}`)));
      };
      area.addEventListener('focus', showOptions);
      const drop = () => { entry.remove(); sync(); };
      area.addEventListener('input', () => {
        const [first, ...rest] = area.value.split('\n');
        if (rest.length) {
          area.value = first;
          if (single) area.blur();
          else if (first.trim() || rest.some(r => r.trim())) {
            let last = area;
            for (const r of rest) last = add(r, last.parentElement);
            last.focus();
          }
        }
        sync();
        autoGrow(area);
        showOptions();
      });
      area.addEventListener('keydown', e => {
        const before = entry.previousElementSibling?.querySelector('textarea');
        if (e.key !== 'Backspace' || area.value || !before) return;
        e.preventDefault();
        before.edit();
        drop();
      });
      // Vent lidt, så et tryk på noget længere nede ikke rammer ved siden af.
      area.addEventListener('blur', showView);
      area.addEventListener('blur', () => setTimeout(() => {
        if (!list.contains(document.activeElement)) picks.hidden = true;
        if (entry.isConnected && !area.value.trim() && areas().length > 1 && document.activeElement !== area) drop();
      }, 200));
      if (after) after.after(entry); else list.append(entry);
      showView();
      rename();
      return area;
    }
    const start = single ? [f.value.replace(/\n/g, ' ')] : entries(f.value);
    (start.length ? start : ['']).forEach(v => add(v));
    if (more) more.hidden = !f.value.trim();
    return { list, more, picks, rename, focus: () => areas()[0].edit() };
  }

  function fieldRow(f) {
    const isBirthday = f.label === 'Fødselsdag' && !f.custom;
    const value = entryList(f, isBirthday ? 'Fx 22. august 1990' : 'Tilføj', isBirthday);
    if (DEFAULT_FIELDS.includes(f.label) && !f.custom) {
      const row = h('div', { class: 'field' },
        h('span', { class: 'label', onclick: value.focus }, f.label), value.list, value.more, value.picks);
      if (isBirthday) {
        const help = h('p', { class: 'sub help' }, 'Skriv dag og måned, fx 22. august. Så kommer den med under Kommende.');
        const check = () => { help.hidden = !f.value.trim() || findDate(f.value, { whole: true })?.date.length === 10; };
        value.list.addEventListener('change', check);
        check();
        row.append(help);
      }
      return row;
    }
    const label = h('input', { class: 'label', 'aria-label': 'Kategoriens navn', placeholder: 'Fx Yndlingssodavand', enterkeyhint: 'next' });
    label.value = f.label;
    let oldLabel = f.label;
    label.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); value.focus(); } });
    label.addEventListener('change', () => {
      const from = oldLabel.trim();
      const to = f.label.trim();
      oldLabel = f.label;
      const others = [...people.values()].filter(p => p !== person && from && to && from !== to &&
        p.fields.some(x => x.custom && sameLabel(x.label, from)));
      if (!others.length) return;
      toast(`Omdøb også hos ${count(others.length, 'anden', 'andre')}?`, {
        label: 'Omdøb', run: () => renameLabel(others, from, to).forEach(p => store.save('people', p)),
      });
    });
    label.addEventListener('input', () => {
      f.label = label.value;
      value.rename();
      touch();
    });
    const row = h('div', { class: 'field own' }, label, value.list, value.more, h('button', {
      type: 'button', class: 'remove', 'aria-label': 'Fjern kategorien fra personen',
      onclick: () => {
        const at = person.fields.indexOf(f);
        person.fields.splice(at, 1);
        touch();
        row.remove();
        toast('Kategorien er fjernet her.', {
          label: 'Fortryd',
          run: () => { person.fields.splice(at, 0, f); touch(); if (row.isConnected || shown === `/person/${person.id}`) render(); },
        });
      },
    }, icon('close')), value.picks);
    return row;
  }
  // Tomme standardfelter ligger som små knapper, så det, du ved, står øverst.
  const isFilled = f => f.custom || f.value.trim() || !DEFAULT_FIELDS.includes(f.label);
  fieldsEl.append(...person.fields.filter(isFilled).map(fieldRow));
  const unused = person.fields.filter(f => !isFilled(f)).map(f => h('button', {
    type: 'button', class: 'chip loose',
    onclick: e => {
      const row = fieldRow(f);
      fieldsEl.append(row);
      row.querySelector('textarea').focus();
      e.currentTarget.remove();
    },
  }, icon('plus'), f.label));
  // Kategorier, du har lavet på andre, ligger klar her med ét tryk.
  const reuse = missing(person, people.values()).filter(l => !DEFAULT_FIELDS.some(d => sameLabel(d, l)));
  const reuseChip = label => h('button', {
    type: 'button', class: 'chip loose',
    onclick: e => {
      const f = { id: newId(), label, value: '', custom: true };
      person.fields.push(f);
      touch();
      const row = fieldRow(f);
      fieldsEl.append(row);
      row.querySelector('textarea').focus();
      e.currentTarget.remove();
    },
  }, icon('plus'), label);
  const SHOWN = 6;
  const more = reuse.length > SHOWN && h('button', {
    type: 'button', class: 'chip loose',
    onclick: () => more.replaceWith(...reuse.slice(SHOWN).map(reuseChip)),
  }, `Vis ${reuse.length - SHOWN} mere`);
  const addField = h('button', {
    type: 'button', class: 'chip loose',
    onclick: () => {
      const f = { id: newId(), label: '', value: '', custom: true };
      person.fields.push(f);
      touch();
      const row = fieldRow(f);
      fieldsEl.append(row);
      row.querySelector('input').focus();
    },
  }, icon('plus'), 'Ny kategori');

  const about = h('button', {
    type: 'button', class: 'plain', disabled: !person.name,
    onclick: () => { commitName(); startNote(`@${person.name} `); },
  }, icon('plus'), `Ny note om ${person.name || 'personen'}`);

  const related = connections(person, people.values());
  const relatedEl = related.length > 0 && h('section', { class: 'timeline' }, h('h2', {}, 'Forbundet med'),
    h('ul', {}, related.map(c => personRow(c.person, c.as))));

  const factRow = f => h('li', { class: `fact ${f.kind}` },
    h('button', { type: 'button', class: 'fact-text', 'aria-label': `Ret: ${f.text}`, onclick: () => openFact({ fact: f, person }) },
      h('span', {}, f.kind === 'citat' ? `»${f.text}«` : f.text),
      f.date && h('span', { class: 'sub' }, `${dateText(f.date)}${f.yearly ? ', hvert år' : ''}`)),
    f.noteId && notes.has(f.noteId) && h('a', { class: 'source', href: `#/note/${f.noteId}` },
      `Noten fra ${dateText(notes.get(f.noteId).date)}`));
  const titles = { fakta: 'Fakta', citat: 'Citater', begivenhed: 'Begivenheder' };
  const facts = Object.entries(titles).map(([kind, title]) => {
    const list = person.facts.filter(f => f.kind === kind);
    return list.length > 0 && h('section', { class: 'timeline' }, h('h2', {}, title), h('ul', {}, list.map(factRow)));
  });
  const addFact = h('button', {
    type: 'button', class: 'plain', disabled: !person.name,
    onclick: () => { commitName(); openFact({ person, kind: 'fakta' }); },
  }, icon('plus'), 'Gem fakta, citat eller begivenhed');

  const timeline = h('section', { class: 'timeline' });
  function showTimeline() {
    const hits = sortedNotes().flatMap(n => {
      const lines = n.text.split('\n').filter(l =>
        findMentions(l, people.values()).some(m => m.person.id === person.id));
      return lines.length ? [{ n, lines }] : [];
    });
    timeline.replaceChildren(h('h2', {}, 'Fra dine noter'),
      hits.length
        ? h('ul', {}, hits.map(({ n, lines }) => h('li', {}, h('a', { class: 'row', href: `#/note/${n.id}` },
          h('span', { class: 'sub' }, relativeDay(n.date)),
          h('span', { class: 'said' }, richText(lines.join('\n').trim(), false))))))
        : h('p', { class: 'sub' }, 'Ingen noter nævner personen endnu.'));
  }
  showTimeline();

  leave = () => {
    commitName();
    // Udfyldte felter må ikke gå tabt, fordi navnet mangler.
    if (drafts[person.id] && person.fields.some(f => f.value.trim())) {
      let fallback = 'Uden navn';
      for (let i = 2; findByName(fallback); i++) fallback = `Uden navn ${i}`;
      setName(fallback);
    }
    if (people.has(person.id) && prune(person, people.values())) store.save('people', person);
  };

  return {
    el: h('main', { class: 'view' },
      backBar('/personer', h('button', {
        type: 'button', 'aria-label': 'Slet person',
        onclick: () => {
          leave = () => {};
          if (people.has(person.id)) {
            deleteWithUndo('people', person, `${person.name} er slettet. Noterne er bevaret.`, '/personer');
          } else goUp('/personer');
        },
      }, icon('trash'))),
      h('div', { class: 'scroll card' },
        h('div', { class: `hero ink${person.ink}` }, badge, name, error),
        fieldsEl, h('div', { class: 'chips' }, unused, reuse.slice(0, SHOWN).map(reuseChip), more, addField), relatedEl, facts, addFact, timeline, about)),
    ready: () => {
      for (const a of fieldsEl.querySelectorAll('textarea')) autoGrow(a);
      if (!person.name) name.focus();
    },
  };
}

// ---------- Tastatur og start ----------

const vv = window.visualViewport;
function fitKeyboard() {
  const open = innerHeight - vv.height > 120 && vv.scale === 1;
  document.documentElement.classList.toggle('keyboard', open);
  app.style.height = open ? `${vv.height}px` : '';
  app.style.transform = open && vv.offsetTop ? `translateY(${vv.offsetTop}px)` : '';
}
vv?.addEventListener('resize', fitKeyboard);
vv?.addEventListener('scroll', fitKeyboard);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.flush();
});
addEventListener('pagehide', () => store.flush());

if ('serviceWorker' in navigator) {
  const hadVersion = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadVersion) return;
    toast('Der er en ny version.', { label: 'Opdatér', run: async () => { await store.flush(); location.reload(); } });
  });
  navigator.serviceWorker.register('sw.js').catch(console.error);
}

try {
  await store.load(saveFailed);
  render();
} catch (err) {
  console.error(err);
  app.replaceChildren(h('main', { class: 'view' }, h('div', { class: 'scroll' }, h('div', { class: 'empty' },
    h('p', { class: 'big' }, 'Dine noter kunne ikke åbnes'),
    h('p', {}, 'Luk appen helt, og åbn den igen. Bruger du privat browsing, så skift til en almindelig fane.')))));
}
