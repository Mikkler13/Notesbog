// Små byggeklodser, som alle skærme bruger.

export function h(tag, props = {}, ...kids) {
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
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM16 16l5 5',
  dates: 'M4 6h16v15H4zM4 11h16M8 3v5M16 3v5',
  safe: 'M7 18a5 5 0 0 1-.6-9.96A6.5 6.5 0 0 1 19 10.2 4 4 0 0 1 18 18M12 21v-9M8.5 15 12 11.5l3.5 3.5',
};
export function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', PATHS[name]);
  svg.append(path);
  return svg;
}

export const newId = () => crypto.randomUUID?.() ??
  [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

function initials(name) {
  const w = name.split(' ').filter(Boolean);
  return ([...(w[0] ?? '?')][0] + (w.length > 1 ? [...w.at(-1)][0] : '')).toLocaleUpperCase('da');
}
export const avatar = p => h('span', { class: `avatar ink${p.ink}`, 'aria-hidden': 'true' }, initials(p.name || '?'));

const toastEl = document.getElementById('toast');
let toastTimer;
export function toast(message, action) {
  clearTimeout(toastTimer);
  const hide = () => toastEl.replaceChildren();
  toastEl.replaceChildren(h('div', { class: 'toast' }, h('span', {}, message),
    action && h('button', { type: 'button', onclick: () => { hide(); action.run(); } }, action.label)));
  toastTimer = setTimeout(hide, action ? 7000 : 4000);
}
