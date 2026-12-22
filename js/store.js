// Al data ligger i IndexedDB på enheden. Seneste ændringer spejles straks i localStorage,
// så intet går tabt, hvis iOS lukker appen, før databasen har nået at gemme.

const JOURNAL = 'notesbog-journal';
const DELAY_MS = 250;

export const notes = new Map();
export const people = new Map();
const maps = { notes, people };

let db;
let onError = () => {};
let askedPersist = false;
const pending = new Map();

const open = () => new Promise((resolve, reject) => {
  const req = indexedDB.open('notesbog', 1);
  req.onupgradeneeded = () => {
    req.result.createObjectStore('notes', { keyPath: 'id' });
    req.result.createObjectStore('people', { keyPath: 'id' });
  };
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});

const run = (store, mode, fn) => new Promise((resolve, reject) => {
  const tx = db.transaction(store, mode);
  const req = fn(tx.objectStore(store));
  tx.oncomplete = () => resolve(req.result);
  tx.onerror = tx.onabort = () => reject(tx.error);
});

const write = async (store, mode, fn) => {
  try {
    return await run(store, mode, fn);
  } catch (err) {
    // iOS kan lukke forbindelsen, mens appen er i baggrunden. Prøv én gang med en ny.
    if (err?.name !== 'InvalidStateError') throw err;
    db = await open();
    return run(store, mode, fn);
  }
};

function readJournal() {
  try { return JSON.parse(localStorage.getItem(JOURNAL)) ?? {}; } catch { return {}; }
}
function editJournal(fn) {
  try {
    const j = readJournal();
    fn(j);
    localStorage.setItem(JOURNAL, JSON.stringify(j));
  } catch { /* Kun en ekstra sikring; databasen gemmer stadig. */ }
}

export async function load(errorHandler) {
  onError = errorHandler;
  db = await open();
  for (const store of ['notes', 'people']) {
    for (const row of await run(store, 'readonly', s => s.getAll())) maps[store].set(row.id, row);
  }
  // Personer fra før trin 2 har ingen liste med fakta.
  const upgrade = row => { row.facts ??= []; return row; };
  people.forEach(upgrade);
  for (const { store, row } of Object.values(readJournal())) {
    if (store === 'people') upgrade(row);
    const saved = maps[store]?.get(row.id);
    if (maps[store] && (!saved || row.updatedAt > saved.updatedAt)) {
      maps[store].set(row.id, row);
      save(store, row, row.updatedAt);
    } else {
      editJournal(j => delete j[row.id]);
    }
  }
}

export function save(store, row, stamp = Date.now()) {
  row.updatedAt = stamp;
  maps[store].set(row.id, row);
  editJournal(j => { j[row.id] = { store, row }; });
  clearTimeout(pending.get(row.id)?.timer);
  pending.set(row.id, { store, row, timer: setTimeout(() => commit(row.id), DELAY_MS) });
}

async function commit(id) {
  const job = pending.get(id);
  if (!job) return;
  clearTimeout(job.timer);
  pending.delete(id);
  const stamp = job.row.updatedAt;
  try {
    await write(job.store, 'readwrite', s => s.put(job.row));
    editJournal(j => { if (j[id]?.row.updatedAt === stamp) delete j[id]; });
    if (!askedPersist) {
      askedPersist = true;
      navigator.storage?.persist?.().catch(() => {});
    }
  } catch (err) {
    onError(err);
  }
}

/** Gem mange rækker på én gang (gendannelse). Enten gemmes alt, eller også gemmes intet. */
export async function saveAll(rows) {
  await flush();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(['notes', 'people'], 'readwrite');
    for (const store of ['notes', 'people']) for (const row of rows[store]) tx.objectStore(store).put(row);
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
  for (const store of ['notes', 'people']) for (const row of rows[store]) maps[store].set(row.id, row);
}

export const flush = () => Promise.all([...pending.keys()].map(commit));

export async function remove(store, id) {
  clearTimeout(pending.get(id)?.timer);
  pending.delete(id);
  maps[store].delete(id);
  editJournal(j => delete j[id]);
  try {
    await write(store, 'readwrite', s => s.delete(id));
  } catch (err) {
    onError(err);
  }
}
