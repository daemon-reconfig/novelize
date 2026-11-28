// Turns PDF / EPUB / TXT / HTML files into a reflowable book:
//   { title, author, cover: Blob|null, chapters: [{ title, blocks: [{t, x?, s?}] }], images: { path: Blob } }
// Block types: 'p' paragraph, 'h' sub-heading, 'img' image (s = key in images), 'hr' scene break.

import JSZip from 'jszip';

export const BASE = process.env.NEXT_PUBLIC_BASE_PATH || '';

const CH_RE =
  /^\s*(?:(?:chapter|chap\.|ch\.|part|book|volume|vol\.|prologue|epilogue|interlude|afterword|foreword|preface|side\s*story|extra|bonus)(?![a-z])|第[\s\d一二三四五六七八九十百千零〇两]+[章节回卷話话])/i;
const TERMINAL = /[.!?…。！？"”'’»」』)\]:—–-]$/;
const norm = (s) => (s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

function cleanText(s) {
  return s
    .replace(/\r/g, '')
    .replace(/[ \t\f\v  -​　]+/g, ' ')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
    .join('\n');
}

export async function hashFile(file) {
  const buf = await file.arrayBuffer();
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)]
    .slice(0, 12)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function detectType(file) {
  const n = (file.name || '').toLowerCase();
  if (n.endsWith('.epub') || file.type === 'application/epub+zip') return 'epub';
  if (n.endsWith('.pdf') || file.type === 'application/pdf') return 'pdf';
  if (n.endsWith('.html') || n.endsWith('.htm') || n.endsWith('.xhtml')) return 'html';
  if (n.endsWith('.txt') || n.endsWith('.md') || file.type.startsWith('text/')) return 'txt';
  return null;
}

export async function parseFile(file, onProgress = () => {}) {
  const type = detectType(file);
  let book;
  if (type === 'epub') book = await parseEPUB(file, onProgress);
  else if (type === 'pdf') book = await parsePDF(file, onProgress);
  else if (type === 'html') book = parseHTMLText(await file.text(), file.name);
  else if (type === 'txt') book = parseTXT(await file.text(), file.name);
  else throw new Error('Unsupported file. Use PDF, EPUB, TXT or HTML.');
  book.chapters = book.chapters.filter((c) => c.blocks.length);
  if (!book.chapters.length) throw new Error('No readable text found in this file.');
  book.chapters.forEach((c, i) => {
    if (!c.title) c.title = `Chapter ${i + 1}`;
  });
  if (!book.title) book.title = file.name.replace(/\.[^.]+$/, '');
  return book;
}

/* ----------------------------- shared DOM walker ---------------------------- */

const BLOCK = new Set(
  'p div section article blockquote li h1 h2 h3 h4 h5 h6 pre figure figcaption dd dt tr table tbody thead ul ol dl header footer aside main body center nav address'.split(
    ' '
  )
);
const SKIP = new Set(['script', 'style', 'head', 'title', 'noscript', 'template', 'rt', 'rp']);

/**
 * Walk a DOM tree collecting blocks.
 * hooks: { onAnchor(id), onImage(src) -> key|null }
 */
function walkDOM(root, push, hooks = {}) {
  let buf = '';
  let heading = 0;
  const flush = () => {
    const t = cleanText(buf);
    buf = '';
    if (t) push({ t: heading ? 'h' : 'p', x: t });
  };
  const visit = (el) => {
    for (const n of el.childNodes) {
      if (n.nodeType === 3) {
        buf += n.nodeValue;
        continue;
      }
      if (n.nodeType !== 1) continue;
      const tag = (n.localName || n.nodeName).toLowerCase();
      if (SKIP.has(tag)) continue;
      const id = n.getAttribute('id') || (tag === 'a' && n.getAttribute('name'));
      if (id && hooks.onAnchor) {
        if (hooks.onAnchor(id, flush)) {
          /* split handled by hook */
        }
      }
      if (tag === 'img' || tag === 'image') {
        const src = n.getAttribute('src') || n.getAttribute('xlink:href') || n.getAttribute('href');
        const key = src && hooks.onImage ? hooks.onImage(src) : null;
        if (key) {
          flush();
          push({ t: 'img', s: key });
        }
        continue;
      }
      if (tag === 'hr') {
        flush();
        push({ t: 'hr' });
        continue;
      }
      if (tag === 'br') {
        buf += '\n';
        continue;
      }
      if (BLOCK.has(tag) || tag === 'svg') {
        flush();
        const isH = /^h[1-6]$/.test(tag);
        if (isH) heading++;
        visit(n);
        flush();
        if (isH) heading--;
        continue;
      }
      visit(n);
    }
  };
  visit(root);
  flush();
}

function finishChapter(ch, list) {
  if (!ch.blocks.length) return;
  // Use / drop a leading heading that duplicates the title
  const first = ch.blocks[0];
  if (first && first.t === 'h') {
    const a = norm(first.x);
    const b = norm(ch.title);
    if (!ch.title) {
      ch.title = first.x.replace(/\n/g, ' — ');
      ch.blocks.shift();
      // merge "Chapter 1" + "The Beginning" double headings
      const nxt = ch.blocks[0];
      if (nxt && nxt.t === 'h' && nxt.x.length < 80 && CH_RE.test(ch.title) && ch.title.length < 20) {
        ch.title += ': ' + nxt.x;
        ch.blocks.shift();
      }
    } else if (a && b && (a === b || a.includes(b) || b.includes(a))) {
      if (first.x.length > ch.title.length && first.x.length < 120) ch.title = first.x.replace(/\n/g, ' — ');
      ch.blocks.shift();
    }
  }
  if (ch.blocks.length) list.push(ch);
}

/* ---------------------------------- EPUB ---------------------------------- */

function dirname(p) {
  const i = p.lastIndexOf('/');
  return i < 0 ? '' : p.slice(0, i + 1);
}
function resolvePath(base, href) {
  if (!href) return '';
  href = href.split('#')[0].split('?')[0];
  try {
    href = decodeURIComponent(href);
  } catch {}
  if (href.startsWith('/')) return href.slice(1);
  const parts = (base + href).split('/');
  const out = [];
  for (const p of parts) {
    if (p === '..') out.pop();
    else if (p !== '.' && p !== '') out.push(p);
  }
  return out.join('/');
}
function parseXML(s) {
  return new DOMParser().parseFromString(s, 'application/xml');
}
function parseXHTML(s) {
  let d = new DOMParser().parseFromString(s, 'application/xhtml+xml');
  if (d.getElementsByTagName('parsererror').length || !d.body) d = new DOMParser().parseFromString(s, 'text/html');
  return d;
}
const byTag = (doc, name) => [...doc.getElementsByTagNameNS('*', name)];

const MIME = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', avif: 'image/avif' };

async function parseEPUB(file, onProgress) {
  const zip = await JSZip.loadAsync(file);
  const lower = {};
  zip.forEach((p, f) => (lower[p.toLowerCase()] = f));
  const getF = (p) => zip.file(p) || lower[p.toLowerCase()] || null;
  const readText = async (p) => (getF(p) ? getF(p).async('string') : null);

  const container = await readText('META-INF/container.xml');
  if (!container) throw new Error('Not a valid EPUB (missing container.xml).');
  const opfPath = parseXML(container).getElementsByTagNameNS('*', 'rootfile')[0]?.getAttribute('full-path');
  const opf = parseXML(await readText(opfPath));
  const base = dirname(opfPath);

  const title = byTag(opf, 'title')[0]?.textContent?.trim() || '';
  const author = byTag(opf, 'creator')[0]?.textContent?.trim() || '';

  const manifest = {};
  for (const it of byTag(opf, 'item')) {
    manifest[it.getAttribute('id')] = {
      href: resolvePath(base, it.getAttribute('href')),
      type: it.getAttribute('media-type') || '',
      props: it.getAttribute('properties') || '',
    };
  }
  const spineEl = byTag(opf, 'spine')[0];
  const spine = byTag(opf, 'itemref')
    .map((r) => manifest[r.getAttribute('idref')])
    .filter(Boolean);

  // cover
  let coverItem = Object.values(manifest).find((m) => m.props.includes('cover-image'));
  if (!coverItem) {
    const metaCover = byTag(opf, 'meta').find((m) => m.getAttribute('name') === 'cover');
    if (metaCover) coverItem = manifest[metaCover.getAttribute('content')];
  }
  if (!coverItem) coverItem = Object.entries(manifest).find(([id, m]) => /cover/i.test(id + m.href) && m.type.startsWith('image/'))?.[1];

  // table of contents
  const toc = [];
  const navItem = Object.values(manifest).find((m) => m.props.split(/\s+/).includes('nav'));
  if (navItem) {
    const nd = parseXHTML((await readText(navItem.href)) || '');
    const navs = [...nd.getElementsByTagName('nav')];
    const nav = navs.find((n) => /toc/.test(n.getAttribute('epub:type') || n.getAttributeNS('http://www.idpf.org/2007/ops', 'type') || '')) || navs[0];
    if (nav)
      for (const a of nav.getElementsByTagName('a')) {
        const href = a.getAttribute('href');
        if (!href) continue;
        toc.push({ file: resolvePath(dirname(navItem.href), href), frag: href.includes('#') ? href.split('#')[1] : '', title: cleanText(a.textContent).replace(/\n/g, ' ') });
      }
  }
  if (!toc.length) {
    const ncxItem = manifest[spineEl?.getAttribute('toc')] || Object.values(manifest).find((m) => m.type === 'application/x-dtbncx+xml');
    if (ncxItem) {
      const nd = parseXML((await readText(ncxItem.href)) || '<x/>');
      for (const np of byTag(nd, 'navPoint')) {
        const src = byTag(np, 'content')[0]?.getAttribute('src');
        const label = byTag(np, 'text')[0]?.textContent;
        if (src) toc.push({ file: resolvePath(dirname(ncxItem.href), src), frag: src.includes('#') ? src.split('#')[1] : '', title: cleanText(label || '').replace(/\n/g, ' ') });
      }
    }
  }
  const tocByFile = new Map();
  for (const e of toc) {
    if (!tocByFile.has(e.file)) tocByFile.set(e.file, []);
    tocByFile.get(e.file).push(e);
  }

  const images = {};
  const wanted = new Set();
  const chapters = [];

  for (let i = 0; i < spine.length; i++) {
    const item = spine[i];
    onProgress(i / spine.length, `Reading section ${i + 1}/${spine.length}`);
    if (!/html|xml/.test(item.type) && !/\.x?html?$/i.test(item.href)) continue;
    const src = await readText(item.href);
    if (!src) continue;
    const doc = parseXHTML(src);
    const entries = tocByFile.get(item.href) || [];
    const frags = new Map(entries.filter((e) => e.frag).map((e) => [e.frag, e.title]));
    const fileTitle = entries.find((e) => !e.frag)?.title || '';
    let cur = { title: fileTitle, blocks: [] };
    const push = (b) => cur.blocks.push(b);
    walkDOM(doc.body || doc.documentElement, push, {
      onAnchor: (id, flush) => {
        if (!frags.has(id)) return false;
        flush();
        if (cur.blocks.length) {
          finishChapter(cur, chapters);
          cur = { title: frags.get(id), blocks: [] };
        } else cur.title = frags.get(id) || cur.title;
        frags.delete(id);
        return true;
      },
      onImage: (s) => {
        const p = resolvePath(dirname(item.href), s);
        if (!getF(p)) return null;
        wanted.add(p);
        return p;
      },
    });
    finishChapter(cur, chapters);
  }

  // Merge tiny untitled fragments (e.g. a lone image page) into the next chapter
  for (const p of wanted) {
    const f = getF(p);
    if (!f) continue;
    const ext = p.split('.').pop().toLowerCase();
    images[p] = new Blob([await f.async('arraybuffer')], { type: MIME[ext] || 'image/*' });
  }
  let cover = null;
  if (coverItem && getF(coverItem.href)) {
    const ext = coverItem.href.split('.').pop().toLowerCase();
    cover = new Blob([await getF(coverItem.href).async('arraybuffer')], { type: MIME[ext] || 'image/jpeg' });
  }
  onProgress(1, 'Done');
  return { title, author, cover, chapters, images };
}

/* ----------------------------------- PDF ----------------------------------- */

let pdfjsP = null;
function loadPdfJs() {
  if (!pdfjsP) {
    const url = `${location.origin}${BASE}/lib/pdf.min.mjs`;
    // Load outside the bundler on purpose: pdf.js ships as a native ES module.
    pdfjsP = new Function('u', 'return import(u)')(url).then((m) => {
      m.GlobalWorkerOptions.workerSrc = `${location.origin}${BASE}/lib/pdf.worker.min.mjs`;
      return m;
    });
  }
  return pdfjsP;
}

function median(a) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}
function pct(a, q) {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(s.length * q))];
}

function groupLines(items, pageH) {
  const its = [];
  for (const it of items) {
    if (!it.str && !it.hasEOL) continue;
    const tr = it.transform;
    const size = Math.hypot(tr[2], tr[3]) || it.height || 10;
    its.push({ x: tr[4], y: tr[5], w: it.width || 0, size, str: it.str || '' });
  }
  its.sort((a, b) => b.y - a.y || a.x - b.x);
  const lines = [];
  for (const it of its) {
    if (!it.str.trim() && !lines.length) continue;
    let line = lines[lines.length - 1];
    if (!line || Math.abs(line.y - it.y) > Math.max(2, Math.min(line.size, it.size) * 0.45)) {
      line = { y: it.y, size: 0, items: [] };
      lines.push(line);
    }
    line.items.push(it);
    if (it.str.trim()) line.size = Math.max(line.size, it.size);
  }
  const out = [];
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    let text = '';
    let end = null;
    for (const it of l.items) {
      if (end !== null && it.x - end > l.size * 0.18 && !/\s$/.test(text) && !/^\s/.test(it.str)) text += ' ';
      text += it.str;
      end = Math.max(end ?? -1e9, it.x + it.w);
    }
    text = text.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const xs = l.items.filter((i) => i.str.trim());
    out.push({ text, x: xs[0].x, x2: end, top: pageH - l.y, size: l.size || 10 });
  }
  return out;
}

const isCJK = (c) => /[　-鿿가-힯＀-￯]/.test(c);
function joinLine(a, b) {
  if (!a) return b;
  if (/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) return a.slice(0, -1) + b;
  if (isCJK(a.slice(-1)) && isCJK(b[0])) return a + b;
  return a + ' ' + b;
}

async function parsePDF(file, onProgress) {
  const pdfjs = await loadPdfJs();
  const data = new Uint8Array(await file.arrayBuffer());
  const pdf = await pdfjs.getDocument({
    data,
    isEvalSupported: false,
    cMapUrl: `${location.origin}${BASE}/lib/cmaps/`,
    cMapPacked: true,
    standardFontDataUrl: `${location.origin}${BASE}/lib/standard_fonts/`,
  }).promise;
  const meta = await pdf.getMetadata().catch(() => null);
  const N = pdf.numPages;

  const pages = [];
  let chars = 0;
  for (let i = 1; i <= N; i++) {
    const page = await pdf.getPage(i);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const lines = groupLines(tc.items, vp.height);
    lines.forEach((l) => (chars += l.text.length));
    pages.push({ w: vp.width, h: vp.height, lines });
    page.cleanup();
    if (i % 3 === 0 || i === N) onProgress((i / N) * 0.9, `Reading page ${i}/${N}`);
  }
  if (chars < N * 20) throw new Error('This PDF has no text layer (it is probably scanned images). OCR is not supported yet.');

  // body font size = size covering most characters
  const sizeCount = new Map();
  for (const p of pages) for (const l of p.lines) {
    const k = Math.round(l.size * 2) / 2;
    sizeCount.set(k, (sizeCount.get(k) || 0) + l.text.length);
  }
  const body = [...sizeCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 10;

  // repeating headers / footers & page numbers
  const edgeKey = (t) => t.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ').trim();
  const edgeCount = new Map();
  for (const p of pages) for (const l of p.lines) {
    if (l.top < p.h * 0.09 || l.top > p.h * 0.91) {
      const k = edgeKey(l.text);
      edgeCount.set(k, (edgeCount.get(k) || 0) + 1);
    }
  }
  const pageNumRe = /^[-–—\s]*(page\s*)?([\divxlc]+)(\s*(of|\/)\s*\d+)?[-–—\s]*$/i;
  for (const p of pages)
    p.lines = p.lines.filter((l) => {
      if (!(l.top < p.h * 0.09 || l.top > p.h * 0.91)) return true;
      if (pageNumRe.test(l.text)) return false;
      return (edgeCount.get(edgeKey(l.text)) || 0) < Math.max(3, N * 0.25);
    });

  // typical line gap
  const gaps = [];
  for (const p of pages)
    for (let i = 1; i < p.lines.length; i++) {
      const a = p.lines[i - 1], b = p.lines[i];
      const g = b.top - a.top;
      if (Math.abs(a.size - body) < 0.6 && Math.abs(b.size - body) < 0.6 && g > 0 && g < body * 3) gaps.push(g);
    }
  const lead = median(gaps) || body * 1.3;

  // build paragraphs
  const paras = []; // {t, x, size, page, indent}
  for (let pi = 0; pi < pages.length; pi++) {
    const p = pages[pi];
    const bl = p.lines.filter((l) => Math.abs(l.size - body) < 0.6);
    const left = pct(bl.map((l) => l.x), 0.1) || pct(p.lines.map((l) => l.x), 0.1);
    const right = pct(bl.map((l) => l.x2), 0.85) || p.w * 0.9;
    const width = Math.max(50, right - left);
    let cur = null;
    let prev = null;
    const startIdx = paras.length;
    for (const l of p.lines) {
      const big = l.size > body * 1.18;
      const indent = l.x - left > body * 0.9 && l.x - left < width * 0.25;
      const centered = l.x - left > width * 0.12 && Math.abs(l.x - left - (right - l.x2)) < width * 0.08;
      let brk = !cur;
      if (cur && prev) {
        const gap = l.top - prev.top;
        const prevShort = prev.x2 < right - width * 0.12;
        const prevVeryShort = prev.x2 < right - width * 0.4;
        if (gap > lead * 1.5 || gap < -2) brk = true;
        else if (indent && !cur.centered) brk = true;
        else if (prevShort && TERMINAL.test(prev.text)) brk = true;
        else if (prevVeryShort && !cur.big) brk = true;
        else if (Math.abs(l.size - cur.size) > body * 0.15) brk = true;
        else if (centered !== cur.centered) brk = true;
        else if (cur.centered && gap > lead * 1.1) brk = true;
      }
      if (brk) {
        cur = { x: l.text, size: l.size, page: pi, indent, centered, big };
        paras.push(cur);
      } else cur.x = joinLine(cur.x, l.text);
      prev = l;
    }
    // continue a paragraph that was split across pages
    if (startIdx > 0 && paras.length > startIdx) {
      const last = paras[startIdx - 1];
      const first = paras[startIdx];
      if (last.page === pi - 1 && !last.big && !first.big && !first.indent && !first.centered && !TERMINAL.test(last.x) && Math.abs(last.size - first.size) < 0.6) {
        last.x = joinLine(last.x, first.x);
        paras.splice(startIdx, 1);
      }
    }
  }

  const blocks = paras.map((p) => {
    const short = p.x.length < 120;
    const isHead = short && (p.size >= body * 1.18 || (CH_RE.test(p.x) && p.x.length < 70));
    return { t: isHead ? 'h' : p.centered && /^[\s*#~•·◇◆=\-–—_]+$/.test(p.x) ? 'hr' : 'p', x: p.x, size: p.size, page: p.page };
  });

  // chapters: prefer the PDF outline
  const chapters = [];
  let outline = [];
  try {
    const ol = (await pdf.getOutline()) || [];
    let flat = ol;
    if (ol.length < 3) flat = ol.flatMap((o) => [o, ...(o.items || [])]);
    for (const o of flat) {
      let dest = o.dest;
      if (typeof dest === 'string') dest = await pdf.getDestination(dest);
      if (!Array.isArray(dest) || !dest[0]) continue;
      const pageIdx = typeof dest[0] === 'number' ? dest[0] : await pdf.getPageIndex(dest[0]);
      outline.push({ title: (o.title || '').trim(), page: pageIdx });
    }
    outline.sort((a, b) => a.page - b.page);
  } catch {
    outline = [];
  }

  const strip = (b) => ({ t: b.t, ...(b.x ? { x: b.x } : {}) });
  if (outline.length >= 2) {
    const splits = [];
    for (const o of outline) {
      const nt = norm(o.title).slice(0, 24);
      let idx = blocks.findIndex((b) => b.page === o.page && b.x && nt && (norm(b.x).startsWith(nt) || nt.startsWith(norm(b.x).slice(0, 24))));
      if (idx < 0) idx = blocks.findIndex((b) => b.page >= o.page);
      if (idx < 0) continue;
      if (splits.length && idx <= splits[splits.length - 1].idx) {
        // two outline entries on the same spot: keep the later (more specific) title
        if (idx === splits[splits.length - 1].idx) splits[splits.length - 1].title = o.title;
        continue;
      }
      splits.push({ idx, title: o.title });
    }
    if (splits.length && splits[0].idx > 0) splits.unshift({ idx: 0, title: 'Front matter' });
    for (let i = 0; i < splits.length; i++) {
      const seg = blocks.slice(splits[i].idx, splits[i + 1]?.idx ?? blocks.length).map(strip);
      finishChapter({ title: splits[i].title, blocks: seg }, chapters);
    }
  } else {
    // headings that look like chapters
    let cur = { title: '', blocks: [] };
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const isChap = b.t === 'h' && (CH_RE.test(b.x) || b.size >= body * 1.45);
      if (isChap) {
        if (cur.blocks.length) {
          // tiny "front" chunk before the first chapter gets its own section
          finishChapter(cur, chapters);
        }
        cur = { title: '', blocks: [] };
      }
      cur.blocks.push(strip(b));
    }
    finishChapter(cur, chapters);
    if (chapters.length < 2 && N > 15) {
      // no structure: split by pages (~10 pages per section)
      chapters.length = 0;
      const per = 10;
      for (let s = 0; s < N; s += per) {
        const seg = blocks.filter((b) => b.page >= s && b.page < s + per).map(strip);
        if (seg.length) chapters.push({ title: `Pages ${s + 1}–${Math.min(N, s + per)}`, blocks: seg });
      }
    }
  }
  onProgress(1, 'Done');
  return {
    title: meta?.info?.Title && !/^(untitled|microsoft word)/i.test(meta.info.Title) ? meta.info.Title : '',
    author: meta?.info?.Author || '',
    cover: await renderPdfCover(pdf).catch(() => null),
    chapters,
    images: {},
  };
}

async function renderPdfCover(pdf) {
  const page = await pdf.getPage(1);
  const vp0 = page.getViewport({ scale: 1 });
  const scale = 360 / vp0.height;
  const vp = page.getViewport({ scale });
  const c = document.createElement('canvas');
  c.width = Math.round(vp.width);
  c.height = Math.round(vp.height);
  await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  return await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.8));
}

/* ------------------------------- TXT & HTML ------------------------------- */

function chaptersFromBlocks(blocks) {
  const chapters = [];
  let cur = { title: '', blocks: [] };
  for (const b of blocks) {
    if (b.t === 'h' && CH_RE.test(b.x)) {
      finishChapter(cur, chapters);
      cur = { title: '', blocks: [] };
    }
    cur.blocks.push(b);
  }
  finishChapter(cur, chapters);
  if (chapters.length < 2) {
    // chunk ~4000 words
    const all = chapters.flatMap((c) => c.blocks);
    chapters.length = 0;
    let seg = [], words = 0;
    for (const b of all) {
      seg.push(b);
      words += (b.x || '').split(/\s+/).length;
      if (words > 4000) {
        chapters.push({ title: `Part ${chapters.length + 1}`, blocks: seg });
        seg = [];
        words = 0;
      }
    }
    if (seg.length) chapters.push({ title: `Part ${chapters.length + 1}`, blocks: seg });
  }
  return chapters;
}

export function parseTXT(text, name = '') {
  text = text.replace(/\r\n?/g, '\n');
  const hasBlank = /\n\s*\n/.test(text);
  const chunks = hasBlank ? text.split(/\n\s*\n+/) : text.split('\n');
  const blocks = [];
  for (let c of chunks) {
    c = hasBlank ? c.split('\n').map((s) => s.trim()).join(' ') : c;
    c = c.replace(/[ \t　]+/g, ' ').trim();
    if (!c) continue;
    if (/^[\s*#~•·◇◆=\-–—_]{3,}$/.test(c)) blocks.push({ t: 'hr' });
    else if (c.length < 80 && CH_RE.test(c)) blocks.push({ t: 'h', x: c });
    else blocks.push({ t: 'p', x: c });
  }
  return { title: name.replace(/\.[^.]+$/, ''), author: '', cover: null, chapters: chaptersFromBlocks(blocks), images: {} };
}

export function parseHTMLText(html, name = '') {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const blocks = [];
  walkDOM(doc.body, (b) => blocks.push(b));
  // treat h1/h2-level headings as chapter starts too
  const chapters = [];
  let cur = { title: '', blocks: [] };
  for (const b of blocks) {
    if (b.t === 'h' && (CH_RE.test(b.x) || b.x.length < 60) && cur.blocks.some((x) => x.t === 'p')) {
      finishChapter(cur, chapters);
      cur = { title: '', blocks: [] };
    }
    cur.blocks.push(b);
  }
  finishChapter(cur, chapters);
  return { title: doc.title || name.replace(/\.[^.]+$/, ''), author: '', cover: null, chapters: chapters.length ? chapters : chaptersFromBlocks(blocks), images: {} };
}

/* --------------------------------- covers --------------------------------- */

export async function makeThumb(blob, h = 150) {
  if (!blob) return null;
  try {
    const bmp = await createImageBitmap(blob);
    const scale = h / bmp.height;
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(bmp.width * scale));
    c.height = h;
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.72);
  } catch {
    return null;
  }
}
