// Brugerens egne kategorier, fx Yndlingssodavand. De har ikke deres eget lager:
// en kategori findes, så længe mindst én person har den.

const fold = s => s.normalize('NFC').trim().toLocaleLowerCase('da');
/** Et felt kan have flere punkter. De gemmes som én linje hver. */
export const entries = value => value.split('\n').map(v => v.trim()).filter(Boolean);
export const inline = value => entries(value).join(', ');

export const sameLabel = (a, b) => fold(a) === fold(b);
const hasLabel = (person, label) => person.fields.some(f => sameLabel(f.label, label));

/** Alle egne kategorier, de mest brugte først. */
export function categories(people) {
  const all = new Map();
  for (const p of people) {
    for (const f of p.fields) {
      const label = f.label.trim();
      if (!f.custom || !label) continue;
      const c = all.get(fold(label)) ?? { label, count: 0 };
      c.count++;
      all.set(fold(label), c);
    }
  }
  return [...all.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'da')).map(c => c.label);
}

/** Kategorier fra andre personer, som denne person ikke har endnu. */
export const missing = (person, people) => categories(people).filter(l => !hasLabel(person, l));

/** Skriv i en kategori uden at overskrive det, der står der. */
export function addToField(person, label, value, id) {
  const field = person.fields.find(f => sameLabel(f.label, label));
  if (!field) person.fields.push({ id, label: label.trim(), value, custom: true });
  else if (!field.value.trim()) field.value = value;
  else if (!fold(field.value).split(/,\s*|\s*\n\s*/).includes(fold(value))) field.value = `${field.value.trim()}\n${value}`;
}

/** Tomme rækker, der ikke gør nytte: uden navn, eller en kategori som andre stadig holder i live. */
export function prune(person, people) {
  const others = categories([...people].filter(p => p.id !== person.id));
  const keep = person.fields.filter(f => !f.custom || f.value.trim() ||
    (f.label.trim() && !others.some(l => sameLabel(l, f.label))));
  const changed = keep.length !== person.fields.length;
  person.fields = keep;
  return changed;
}

export function renameLabel(people, from, to) {
  return [...people].filter(p => {
    const hits = p.fields.filter(f => f.custom && sameLabel(f.label, from));
    hits.forEach(f => { f.label = to; });
    return hits.length > 0;
  });
}
