// Tiny IndexedDB wrapper. Everything the app stores lives on this device.
//   books : id -> { id, title, author, chapters, images, file, fileName, fileType }
//   meta  : id -> { id, title, author, cover, chapterCount, size, progress, lastRead, added, shared, terms }
//   tr    : `${id}|${ch}|${lang}` -> { title, blocks: [] }   (translation cache)

const DB_NAME = 'novelize';
const DB_VER = 1;
let dbp = null;

function open() {
  if (dbp) return dbp;
  dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, DB_VER);
    r.onupgradeneeded = () => {
      const d = r.result;
      for (const s of ['books', 'meta', 'tr']) if (!d.objectStoreNames.contains(s)) d.createObjectStore(s);
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return dbp;
}

function req(store, mode, fn) {
  return open().then(
    (d) =>
      new Promise((resolve, reject) => {
        const t = d.transaction(store, mode);
        const r = fn(t.objectStore(store));
        t.oncomplete = () => resolve(r && 'result' in r ? r.result : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

export const get = (store, key) => req(store, 'readonly', (s) => s.get(key));
export const put = (store, key, val) => req(store, 'readwrite', (s) => s.put(val, key));
export const del = (store, key) => req(store, 'readwrite', (s) => s.delete(key));
export const all = (store) => req(store, 'readonly', (s) => s.getAll());

export async function delPrefix(store, prefix) {
  const range = IDBKeyRange.bound(prefix, prefix + '￿');
  return req(store, 'readwrite', (s) => s.delete(range));
}

export async function updateMeta(id, patch) {
  const m = await get('meta', id);
  if (!m) return null;
  const next = { ...m, ...(typeof patch === 'function' ? patch(m) : patch) };
  await put('meta', id, next);
  return next;
}

export async function deleteBook(id) {
  await del('books', id);
  await del('meta', id);
  await delPrefix('tr', id + '|');
}

export async function estimate() {
  try {
    const e = await navigator.storage?.estimate?.();
    return e || null;
  } catch {
    return null;
  }
}

export async function persist() {
  try {
    return await navigator.storage?.persist?.();
  } catch {
    return false;
  }
}
