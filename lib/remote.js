// Linked folders: Google Drive and MEGA.
// Listing a folder only reads names and sizes; a book's bytes are fetched the first time it's opened.
//  - Google Drive: folder listing goes through our /api/drive route (Drive's folder page has no CORS);
//    file bytes come straight from drive.usercontent.google.com, which allows cross-origin reads.
//  - MEGA: everything happens in the browser with megajs; files are decrypted locally.

export const BOOK_EXT = /\.(pdf|epub|txt|md|html?|xhtml)$/i;
const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';

export function parseLink(raw) {
  const url = (raw || '').trim();
  let m;
  if ((m = url.match(/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders|embeddedfolderview\?id=)\/?([\w-]{10,})/)) || (m = url.match(/drive\.google\.com\/open\?id=([\w-]{10,})/))) {
    const rk = url.match(/resourcekey=([\w-]+)/)?.[1];
    return { kind: 'gdrive', folderId: m[1], resourceKey: rk || '', url };
  }
  if ((m = url.match(/drive\.google\.com\/file\/d\/([\w-]{10,})/))) return { kind: 'gdrive-file', fileId: m[1], url };
  if (/mega\.(nz|co\.nz|io)\//.test(url)) {
    if (/\/folder\/|#F!/.test(url)) return { kind: 'mega', url };
    if (/\/file\/|#!/.test(url)) return { kind: 'mega-file', url };
  }
  return null;
}

export const sourceLabel = (kind) => (kind?.startsWith('gdrive') ? 'Google Drive' : 'MEGA');

/* --------------------------------- Google Drive --------------------------------- */

async function driveFolder(id, rk) {
  const r = await fetch(`${BASE}/api/drive/?id=${encodeURIComponent(id)}${rk ? `&rk=${encodeURIComponent(rk)}` : ''}`);
  const j = await r.json().catch(() => ({ error: `Listing failed (${r.status})` }));
  if (!r.ok || j.error) throw new Error(j.error || `Listing failed (${r.status})`);
  return j;
}

async function listDrive(src, onProgress) {
  const root = await driveFolder(src.folderId, src.resourceKey);
  const files = [];
  const queue = [{ id: src.folderId, path: '', data: root }];
  let folders = 0;
  while (queue.length && folders < 60) {
    const f = queue.shift();
    const data = f.data || (await driveFolder(f.id));
    folders++;
    onProgress?.(`Scanned ${folders} folder${folders === 1 ? '' : 's'}, found ${files.length} books`);
    for (const it of data.items) {
      if (it.folder) {
        if (f.path.split('/').length < 4) queue.push({ id: it.id, path: f.path + it.name + '/' });
      } else if (BOOK_EXT.test(it.name)) files.push({ key: it.id, name: it.name, path: f.path, size: 0, ref: { fileId: it.id } });
    }
  }
  return { name: root.name || 'Google Drive folder', files };
}

async function fetchDrive(ref, name, onProgress) {
  // Drive blocks cross-site browser downloads, so bytes stream through our /api/drive/file route.
  const url = `${BASE}/api/drive/file/?id=${encodeURIComponent(ref.fileId)}${ref.resourceKey ? `&rk=${encodeURIComponent(ref.resourceKey)}` : ''}`;
  let r;
  try {
    r = await fetch(url);
  } catch {
    throw new Error('Couldn’t reach Google Drive. Check your connection and try again.');
  }
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    throw new Error(j?.error || `Google Drive download failed (${r.status}).`);
  }
  const type = r.headers.get('content-type') || '';
  const total = +r.headers.get('content-length') || 0;
  const cd = r.headers.get('content-disposition') || '';
  const fromHeader = (cd.match(/filename\*=UTF-8''([^;]+)/i) || [])[1] || (cd.match(/filename="([^"]+)"/i) || [])[1];
  if (fromHeader && (!name || !BOOK_EXT.test(name))) name = decodeURIComponent(fromHeader);
  const reader = r.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress?.(total ? got / total : 0, got);
  }
  return new File(parts, name, { type: type === 'application/octet-stream' ? '' : type });
}

/* ------------------------------------- MEGA ------------------------------------- */

let megaP = null;
const loadMega = () => (megaP ||= import('megajs'));
const megaCache = new Map();
// Files inside a shared folder have no nodeId; their handle is the second part of downloadId.
const megaKey = (n) => n.nodeId || (Array.isArray(n.downloadId) ? n.downloadId[n.downloadId.length - 1] : n.downloadId) || '';

async function megaRoot(url) {
  if (megaCache.has(url)) return megaCache.get(url);
  const { File: MegaFile } = await loadMega();
  const p = (async () => {
    const f = MegaFile.fromURL(url);
    await f.loadAttributes();
    return f;
  })();
  megaCache.set(url, p);
  p.catch(() => megaCache.delete(url));
  return p;
}

async function listMega(src, onProgress) {
  let root;
  try {
    root = await megaRoot(src.url);
  } catch (e) {
    throw new Error('MEGA couldn’t open that link. Check that it includes the key (the part after #).');
  }
  const files = [];
  const walk = (node, path, depth) => {
    for (const c of node.children || []) {
      if (c.directory) {
        if (depth < 4) walk(c, path + c.name + '/', depth + 1);
      } else if (BOOK_EXT.test(c.name || '')) files.push({ key: megaKey(c), name: c.name, path, size: c.size || 0, ref: { nodeId: megaKey(c) } });
    }
  };
  if (root.directory) walk(root, '', 0);
  else if (BOOK_EXT.test(root.name || '')) files.push({ key: megaKey(root) || 'file', name: root.name, path: '', size: root.size || 0, ref: { nodeId: megaKey(root) } });
  onProgress?.(`Found ${files.length} books`);
  return { name: root.name || 'MEGA folder', files };
}

async function fetchMega(src, ref, onProgress) {
  const root = await megaRoot(src.url);
  let node = root;
  if (root.directory) {
    node = root.find((f) => !f.directory && megaKey(f) === ref.nodeId, true);
    if (!node) throw new Error('This book is no longer in the MEGA folder.');
  }
  const total = node.size || 0;
  return await new Promise((resolve, reject) => {
    const parts = [];
    let got = 0;
    const s = node.download({});
    s.on('data', (d) => {
      parts.push(d);
      got += d.length;
      onProgress?.(total ? got / total : 0, got);
    });
    s.on('error', (e) => reject(new Error('MEGA download failed: ' + (e?.message || e))));
    s.on('end', () => resolve(new File(parts, node.name, { type: '' })));
  });
}

/* ------------------------------------- public ------------------------------------- */

export async function listSource(src, onProgress) {
  if (src.kind === 'gdrive') return listDrive(src, onProgress);
  if (src.kind === 'mega' || src.kind === 'mega-file') return listMega(src, onProgress);
  if (src.kind === 'gdrive-file') return { name: 'Google Drive file', files: [{ key: src.fileId, name: 'book', path: '', size: 0, ref: { fileId: src.fileId }, unnamed: true }] };
  throw new Error('Unsupported link');
}

export async function fetchRemote(remote, onProgress) {
  if (remote.kind.startsWith('gdrive')) return fetchDrive(remote.ref, remote.name, onProgress);
  return fetchMega({ url: remote.url }, remote.ref, onProgress);
}

/* ----------------------------------- linked folders ----------------------------------- */

const KEY = 'novelize.sources.v1';
export function loadSources() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}
export function saveSources(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}
export const remoteId = (srcId, key) => `r-${srcId}-${key}`.replace(/[^\w-]/g, '_');
