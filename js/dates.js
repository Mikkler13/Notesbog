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

// ---------- Datoer i almindelig tekst ----------
// En dato gemmes som "ÅÅÅÅ-MM-DD", eller "ÅÅÅÅ-MM" når kun måneden kendes ("skal føde i februar").

const MONTHS = ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august',
  'september', 'oktober', 'november', 'december'];
const DAYS = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
const MON = 'januar|jan|februar|feb|marts|mar|april|apr|maj|juni|jun|juli|jul|august|aug|september|sept|sep|oktober|okt|november|nov|december|dec';
const PRE = '(?:^|[^\\p{L}\\p{N}])';
const POST = '(?![\\p{L}\\p{N}])';
const rx = s => new RegExp(PRE + s + POST, 'iu');
const DAY_MONTH = rx(`(\\d{1,2})\\.?\\s*(${MON})\\.?(?:\\s+(\\d{4}))?`);
const FULL_NUMERIC = rx('(\\d{1,2})[/.-](\\d{1,2})(?:[/.-]|\\s+(?=\\d{4}))(\\d{4}|\\d{2})');
const SHORT_NUMERIC = rx('(\\d{1,2})/(\\d{1,2})');
const IN_MONTH = rx(`(?:i|til)\\s+(${MONTHS.join('|')})(?:\\s+(\\d{4}))?`);
const ONLY_MONTH = new RegExp(`^\\s*(?:i\\s+)?(${MON})\\.?(?:\\s+(\\d{4}))?\\s*$`, 'iu');
const RELATIVE = rx('i (morgen|overmorgen)');
const WEEKDAY = rx(`på (${DAYS.join('|')})`);

const monthNo = s => MONTHS.findIndex(m => m.startsWith(s.toLowerCase().slice(0, 3))) + 1;
const real = (y, m, d) => {
  const x = new Date(y, m - 1, d);
  return x.getMonth() === m - 1 && x.getDate() === d;
};
const plusDays = (iso, n) => {
  const d = parse(iso);
  return localISO(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};

/**
 * Find en dato i dansk tekst. Uden årstal vælges første gang datoen falder fra og med `base`.
 * `whole` bruges til datofelter, hvor teksten kun er en dato, og kortere former er tilladt.
 */
export function findDate(text, { base = localISO(), whole = false } = {}) {
  const baseYear = Number(base.slice(0, 4));
  const day = (d, m, y) => {
    d = Number(d); m = Number(m);
    if (y) {
      y = Number(y);
      if (y < 100) y += y > (baseYear % 100) + 20 ? 1900 : 2000;
      return real(y, m, d) ? { date: `${y}-${pad(m)}-${pad(d)}`, hasYear: true } : null;
    }
    for (let year = baseYear; year < baseYear + 9; year++) {
      const date = `${year}-${pad(m)}-${pad(d)}`;
      if (real(year, m, d) && date >= base) return { date, hasYear: false };
    }
    return null;
  };
  const month = (m, y) => {
    m = monthNo(m);
    y = y ? Number(y) : baseYear + (m < Number(base.slice(5, 7)) ? 1 : 0);
    return { date: `${y}-${pad(m)}`, hasYear: true };
  };
  let hit;
  if (whole && /^\d{4}-\d{2}-\d{2}$/.test(text.trim())) {
    const [y, m, d] = text.trim().split('-');
    return day(d, m, y);
  }
  if ((hit = text.match(DAY_MONTH))) return day(hit[1], monthNo(hit[2]), hit[3]);
  if ((hit = text.match(FULL_NUMERIC))) return day(hit[1], hit[2], hit[3]);
  if (whole && (hit = text.match(SHORT_NUMERIC))) return day(hit[1], hit[2]);
  if ((hit = text.match(RELATIVE))) {
    return { date: plusDays(base, hit[1].toLowerCase() === 'morgen' ? 1 : 2), hasYear: true };
  }
  if ((hit = text.match(WEEKDAY))) {
    const ahead = (DAYS.indexOf(hit[1].toLowerCase()) - parse(base).getDay() + 7) % 7 || 7;
    return { date: plusDays(base, ahead), hasYear: true };
  }
  if ((hit = text.match(IN_MONTH))) return month(hit[1], hit[2]);
  if (whole && (hit = text.match(ONLY_MONTH))) return month(hit[1], hit[2]);
  return null;
}

export function dateText(date) {
  const [y, m, d] = date.split('-').map(Number);
  return d ? `${d}. ${MONTHS[m - 1]} ${y}` : `${MONTHS[m - 1]} ${y}`;
}
export const monthTitle = date => {
  const s = dateText(date.slice(0, 7));
  return s[0].toUpperCase() + s.slice(1);
};

export const daysUntil = (iso, today = new Date()) =>
  Math.round((parse(iso) - parse(localISO(today))) / 864e5);

export function countdown(date, today = new Date()) {
  if (date.length === 7) return date === localISO(today).slice(0, 7) ? 'Denne måned' : '';
  const n = daysUntil(date, today);
  return n === 0 ? 'I dag' : n === 1 ? 'I morgen' : `Om ${n} dage`;
}

/** Fødselsdage og daterede punkter det næste år, tidligst først. */
export function upcoming(people, today = new Date()) {
  const now = localISO(today);
  const out = [];
  const nextYearly = date => findDate(`${Number(date.slice(8))}. ${MONTHS[Number(date.slice(5, 7)) - 1]}`, { base: now })?.date;
  for (const person of people) {
    const birthday = person.fields.find(f => f.label === 'Fødselsdag')?.value;
    const born = birthday && findDate(birthday, { base: now, whole: true });
    if (born && born.date.length === 10) {
      const date = nextYearly(born.date);
      const age = born.hasYear ? Number(date.slice(0, 4)) - Number(born.date.slice(0, 4)) : 0;
      if (date) out.push({ date, person, text: age > 0 ? `Fylder ${age}` : 'Fødselsdag' });
    }
    for (const fact of person.facts) {
      if (!fact.date) continue;
      const date = fact.yearly && fact.date.length === 10 ? nextYearly(fact.date) : fact.date;
      if (date && date >= now.slice(0, date.length)) out.push({ date, person, text: fact.text, fact });
    }
  }
  const limit = `${Number(now.slice(0, 4)) + 1}${now.slice(4)}`;
  return out.filter(x => x.date <= limit).sort((a, b) => a.date.localeCompare(b.date));
}

/** Det, der sker inden for en uge. Hele måneder tæller med omkring den første. */
export const soon = (list, today = new Date()) => list.filter(x => {
  const n = daysUntil(x.date.length === 7 ? `${x.date}-01` : x.date, today);
  return n <= 7 && n > -7;
});
