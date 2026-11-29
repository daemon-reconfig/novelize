// Turns a File into a stored book (books + meta records).
import * as store from './store';
import { detectType, hashFile, makeThumb, parseFile } from './parsers';
import { fetchRemote } from './remote';

export const countWords = (blocks) => blocks.reduce((x, b) => x + (b.x ? b.x.split(/\s+/).length : 0), 0);

/**
 * Parse and store a file.
 * @param {File} file
 * @param {object} o  { id?: fixed id (remote books), extra?: meta fields, onProgress?(p, msg) }
 * @returns {Promise<{id, meta, existed}>}
 */
export async function ingestFile(file, o = {}) {
  const type = detectType(file);
  if (!type) throw new Error(`“${file.name}” isn’t a PDF, EPUB, TXT or HTML file.`);
  const hash = await hashFile(file);
  const id = o.id || hash;
  if (!o.id) {
    const existing = await store.get('meta', id);
    if (existing) return { id, meta: existing, existed: true };
  }
  const book = await parseFile(file, o.onProgress || (() => {}));
  const thumb = await makeThumb(book.cover);
  const lengths = book.chapters.map((c) => countWords(c.blocks));
  await store.put('books', id, { id, chapters: book.chapters, images: book.images, file, fileName: file.name, fileType: file.type });
  const prev = (await store.get('meta', id)) || {};
  const meta = {
    added: Date.now(),
    lastRead: 0,
    progress: { ch: 0, b: -1, pct: 0 },
    shared: false,
    terms: [],
    ...prev,
    id,
    hash,
    title: (book.title && book.title.length > 2 ? book.title : '') || prev.title || file.name.replace(/\.[^.]+$/, ''),
    author: book.author || prev.author || '',
    cover: thumb || prev.cover || null,
    type,
    size: file.size,
    words: lengths.reduce((a, b) => a + b, 0),
    lengths,
    chapterCount: book.chapters.length,
    fetched: true,
    ...(o.extra || {}),
  };
  await store.put('meta', id, meta);
  return { id, meta, existed: false };
}

/** Fetch a linked (Drive / MEGA) book on first open, then parse and store it under its existing id. */
export async function materialize(meta, onProgress) {
  const file = await fetchRemote(meta.remote, (p, bytes) => onProgress?.({ stage: 'fetch', p, bytes }));
  onProgress?.({ stage: 'parse', p: 0 });
  return ingestFile(file, { id: meta.id, onProgress: (p, msg) => onProgress?.({ stage: 'parse', p, msg }) });
}

/** Drop the stored copy of a linked book but keep it on the shelf (and keep progress, glossary). */
export async function evict(id) {
  await store.del('books', id);
  return store.updateMeta(id, { fetched: false, shared: false });
}
