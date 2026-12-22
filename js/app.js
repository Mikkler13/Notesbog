import * as store from './store.js';
import { localISO, longDay, relativeDay } from './dates.js';
import {
  cleanName, findMentions, findUnlinked, renameInText, sameName, suggest,
} from './mentions.js';

const { notes, people } = store;
const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const INKS = 8;
const DEFAULT_FIELDS = ['Relation', 'Fødselsdag', 'Partner', 'Børn', 'Studie eller arbejde', 'Kan lide'];

// ---------- Hjælpere ----------

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter(k => k != null && k !== false));
  return el;
}

const PATHS = {
  back: 'm15 5-7 7 7 7',
  note: 'M6 3h9l4 4v14H6zM9 11h7M9 15h7',
  people: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM2 21a7 7 0 0 1 14 0M16 3.5a4 4 0 0 1 0 7M18.5 14.5A7 7 0 0 1 22 21',
  plus: 'M12 5v14M5 12h14',
  trash: 'M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13',
  close: 'm7 7 10 10M17 7 7 17',
};
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

const newId = () => crypto.randomUUID?.() ??
  [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

const sortedPeople = () => [...people.values()].sort((a, b) => a.name.localeCompare(b.name, 'da'));
const sortedNotes = () => [...notes.values()]
  .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
const findByName = name => [...people.values()].find(p => sameName(p.name, name));

function initials(name) {
  const w = name.split(' ').filter(Boolean);
  return ([...(w[0] ?? '?')][0] + (w.length > 1 ? [...w.at(-1)][0] : '')).toLocaleUpperCase('da');
}
const avatar = p => h('span', { class: `avatar ink${p.ink}`, 'aria-hidden': 'true' }, initials(p.name || '?'));

/** Tekst med navne i personens egen farve. Den samlede tekst er tegn for tegn den samme som i noten. */
function richText(text, asLinks) {
  const out = document.createDocumentFragment();
  let pos = 0;
  for (const m of findMentions(text, people.values())) {
    const label = text.slice(m.start, m.end);
    out.append(text.slice(pos, m.start), asLinks
      ? h('a', { class: `mention ink${m.person.ink}`, href: `#/person/${m.person.id}` }, label)
      : h('span', { class: `mention ink${m.person.ink}` }, label));
    pos = m.end;
  }
  out.append(text.slice(pos));
  return out;
}

let toastTimer;
function toast(message, action) {
  clearTimeout(toastTimer);
  const hide = () => toastEl.replaceChildren();
  toastEl.replaceChildren(h('div', { class: 'toast' }, h('span', {}, message),
    action && h('button', { type: 'button', onclick: () => { hide(); action.run(); } }, action.label)));
  toastTimer = setTimeout(hide, action ? 7000 : 4000);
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
    fields: DEFAULT_FIELDS.map(label => ({ id: newId(), label, value: '' })),
  };
}

function addPerson(name) {
  const existing = findByName(name);
  if (existing) return existing;
  const p = draftPerson(name);
  store.save('people', p);
  return p;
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

function render(opts = {}) {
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
  return h('nav', { class: 'tabs', 'aria-label': 'Hovedmenu' },
    tab('noter', 'Noter', 'note'), tab('personer', 'Personer', 'people'),
    h('button', { type: 'button', class: 'new', onclick: current === 'noter' ? () => startNote() : startPerson },
      icon('plus'), current === 'noter' ? 'Ny note' : 'Ny person'));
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

function noteList() {
  const list = sortedNotes();
  const days = Object.entries(Object.groupBy?.(list, n => n.date) ??
    list.reduce((o, n) => ((o[n.date] ??= []).push(n), o), {}));
  return {
    el: h('main', { class: 'view' },
      h('div', { class: 'scroll' },
        h('h1', { class: 'title' }, 'Noter'),
        isIOS && !isInstalled && h('p', { class: 'hint' },
          h('strong', {}, 'Læg Notesbog på hjemmeskærmen, før du skriver. '),
          'Tryk på Del og derefter Føj til hjemmeskærm. Noter, du skriver her i browseren, følger ikke med over i appen.'),
        !list.length && h('div', { class: 'empty' },
          h('p', { class: 'big' }, 'Hvem har du talt med i dag?'),
          h('p', {}, 'Skriv en note, og sæt @ foran et navn. Så samler Notesbog alt om personen ét sted.')),
        days.map(([date, items]) => h('section', { class: 'day' },
          h('h2', {}, relativeDay(date)),
          h('ul', {}, items.map(n => h('li', {},
            h('a', { class: 'row', href: `#/note/${n.id}` },
              h('span', { class: 'preview' }, richText(n.text.trim(), false))))))))),
      tabs('noter')),
  };
}

function noteView(note, { edit }) {
  let text = note.text;
  const read = h('div', { class: 'text read' });
  const area = h('textarea', {
    class: 'text', 'aria-label': 'Notens tekst', rows: 1, autocapitalize: 'sentences',
    placeholder: 'Hvem mødte du, og hvad sagde de?', hidden: true,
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
    const key = JSON.stringify([linked.map(p => p.id), loose.map(l => l.person.id)]);
    if (key === chipKey) return;
    chipKey = key;
    chips.replaceChildren(
      ...linked.map(p => h('a', { class: 'chip', href: `#/person/${p.id}` }, avatar(p), p.name)),
      ...loose.map(({ person: p }) => h('button', {
        type: 'button', class: 'chip loose', onmousedown: e => e.preventDefault(), onclick: () => link(p),
      }, icon('plus'), `Knyt til ${p.name}`)));
  }
  function link(p) {
    const hit = findUnlinked(text, people.values()).find(l => l.person.id === p.id);
    if (hit) replace(hit.start, hit.end, `@${p.name}`);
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

  function showHelper() {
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
  const onSelection = () => { if (document.activeElement === area) showHelper(); };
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
    document.removeEventListener('selectionchange', onSelection);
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

// ---------- Personer ----------

function peopleList() {
  const list = sortedPeople();
  return {
    el: h('main', { class: 'view' },
      h('div', { class: 'scroll' },
        h('h1', { class: 'title' }, 'Personer'),
        !list.length && h('div', { class: 'empty' },
          h('p', { class: 'big' }, 'Ingen personer endnu'),
          h('p', {}, 'De dukker op her, når du skriver @ og et navn i en note. Du kan også oprette dem selv.')),
        h('ul', { class: 'people' }, list.map(p => {
          const f = p.fields.find(x => x.value.trim());
          return h('li', {}, h('a', { class: 'row person', href: `#/person/${p.id}` }, avatar(p),
            h('span', { class: 'who' }, h('strong', {}, p.name),
              f && h('span', { class: 'sub' }, f.label === 'Relation' ? f.value : `${f.label}: ${f.value}`))));
        }))),
      tabs('personer')),
  };
}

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
      about.disabled = false;
      about.lastChild.textContent = `Ny note om ${person.name}`;
    }
    if (!next) name.value = person.name;
  }
  name.addEventListener('change', commitName);
  name.addEventListener('keydown', e => { if (e.key === 'Enter') name.blur(); });

  const fieldsEl = h('div', { class: 'fields' });
  function fieldRow(f) {
    const value = h('textarea', { rows: 1, 'aria-label': f.label || 'Indhold', placeholder: 'Tilføj' });
    value.value = f.value;
    value.addEventListener('input', () => { f.value = value.value; touch(); autoGrow(value); });
    if (DEFAULT_FIELDS.includes(f.label) && !f.custom) {
      return h('label', { class: 'field' }, h('span', { class: 'label' }, f.label), value);
    }
    const label = h('input', { class: 'label', 'aria-label': 'Feltets navn', placeholder: 'Fx Yndlingsis' });
    label.value = f.label;
    label.addEventListener('input', () => {
      f.label = label.value;
      value.setAttribute('aria-label', f.label || 'Indhold');
      touch();
    });
    const row = h('div', { class: 'field' }, label, value, h('button', {
      type: 'button', class: 'remove', 'aria-label': 'Fjern felt',
      onclick: () => {
        const at = person.fields.indexOf(f);
        person.fields.splice(at, 1);
        touch();
        row.remove();
        toast('Feltet er fjernet.', {
          label: 'Fortryd',
          run: () => { person.fields.splice(at, 0, f); touch(); if (row.isConnected || shown === `/person/${person.id}`) render(); },
        });
      },
    }, icon('close')));
    return row;
  }
  fieldsEl.append(...person.fields.map(fieldRow));
  const addField = h('button', {
    type: 'button', class: 'plain',
    onclick: () => {
      const f = { id: newId(), label: '', value: '', custom: true };
      person.fields.push(f);
      touch();
      const row = fieldRow(f);
      fieldsEl.append(row);
      row.querySelector('input').focus();
    },
  }, icon('plus'), 'Tilføj felt');

  const about = h('button', {
    type: 'button', class: 'plain', disabled: !person.name,
    onclick: () => { commitName(); startNote(`@${person.name} `); },
  }, icon('plus'), `Ny note om ${person.name || 'personen'}`);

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
        fieldsEl, addField, timeline, about)),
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

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(console.error);

try {
  await store.load(saveFailed);
  render();
} catch (err) {
  console.error(err);
  app.replaceChildren(h('main', { class: 'view' }, h('div', { class: 'scroll' }, h('div', { class: 'empty' },
    h('p', { class: 'big' }, 'Dine noter kunne ikke åbnes'),
    h('p', {}, 'Luk appen helt, og åbn den igen. Bruger du privat browsing, så skift til en almindelig fane.')))));
}
