const pad = n => String(n).padStart(2, '0');

/** Lokal dato som ÅÅÅÅ-MM-DD (ikke UTC, så en note skrevet kl. 00.30 får den rigtige dag). */
export const localISO = (d = new Date()) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const parse = iso => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
};

export function longDay(iso, today = new Date()) {
  const date = parse(iso);
  const opts = { weekday: 'long', day: 'numeric', month: 'long' };
  if (date.getFullYear() !== today.getFullYear()) opts.year = 'numeric';
  const s = new Intl.DateTimeFormat('da-DK', opts).format(date).replace(' den ', ' ');
  return s[0].toUpperCase() + s.slice(1);
}

export function relativeDay(iso, today = new Date()) {
  if (iso === localISO(today)) return 'I dag';
  const y = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (iso === localISO(y)) return 'I går';
  return longDay(iso, today);
}
