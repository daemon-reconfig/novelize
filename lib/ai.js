// "Ask your library": bring-your-own-key AI agent that runs entirely in the browser.
// The model gets tools over the local library (list, search, read, contents). Requests go straight
// from this browser to the provider the reader picked; Novelize has no server in between.

import * as store from './store';

/* ------------------------------------ settings ------------------------------------ */

export const PROVIDERS = {
  anthropic: { label: 'Claude (Anthropic)', models: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'], keyHint: 'sk-ant-…', keyUrl: 'https://console.anthropic.com/settings/keys' },
  openai: { label: 'OpenAI-compatible', models: [], keyHint: 'sk-…', base: 'https://openrouter.ai/api/v1' },
};
const KEY = 'novelize.ai.v1';
export function loadAI() {
  try {
    return { provider: 'anthropic', apiKey: '', model: 'claude-sonnet-5-5', baseUrl: PROVIDERS.openai.base, spoilerFree: true, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { provider: 'anthropic', apiKey: '', model: 'claude-sonnet-5-5', baseUrl: PROVIDERS.openai.base, spoilerFree: true };
  }
}
export function saveAI(s) {
  localStorage.setItem(KEY, JSON.stringify(s));
}

/* -------------------------------------- index -------------------------------------- */

const tok = (s) => (s.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter((w) => w.length > 1 || /[぀-鿿]/.test(w));
const indexCache = new Map(); // bookId -> {passages, df, avg}

async function bookIndex(id) {
  if (indexCache.has(id)) return indexCache.get(id);
  const b = await store.get('books', id);
  if (!b) return null;
  const passages = [];
  b.chapters.forEach((ch, ci) => {
    let cur = null;
    ch.blocks.forEach((blk, bi) => {
      if (!blk.x) return;
      if (!cur || cur.text.length > 900) {
        cur = { ch: ci, b: bi, text: '' };
        passages.push(cur);
      }
      cur.text += (cur.text ? '\n' : '') + blk.x;
    });
  });
  const df = new Map();
  let total = 0;
  for (const p of passages) {
    const tf = new Map();
    for (const w of tok(p.text)) tf.set(w, (tf.get(w) || 0) + 1);
    p.tf = tf;
    p.len = [...tf.values()].reduce((a, c) => a + c, 0);
    total += p.len;
    for (const w of tf.keys()) df.set(w, (df.get(w) || 0) + 1);
  }
  const idx = { passages, df, avg: total / Math.max(1, passages.length), chapters: b.chapters };
  indexCache.set(id, idx);
  return idx;
}
export function clearIndex(id) {
  id ? indexCache.delete(id) : indexCache.clear();
}

function bm25(idx, q, maxCh) {
  const terms = [...new Set(tok(q))];
  const phrase = q.toLowerCase().trim();
  const N = idx.passages.length;
  const out = [];
  for (const p of idx.passages) {
    if (maxCh != null && p.ch > maxCh) continue;
    let s = 0;
    for (const t of terms) {
      const f = p.tf.get(t);
      if (!f) continue;
      const n = idx.df.get(t) || 0;
      const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
      s += idf * ((f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (p.len / idx.avg))));
    }
    if (s > 0 && phrase.length > 3 && p.text.toLowerCase().includes(phrase)) s *= 1.6;
    if (s > 0) out.push([s, p]);
  }
  return out;
}

/* -------------------------------------- tools -------------------------------------- */

export const TOOLS = [
  {
    name: 'list_books',
    description: 'List the books in the reader’s library with ids, authors, chapter counts and how far the reader has got.',
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'search_library',
    description:
      'Full-text search over the library. Returns the best-matching passages with book_id, chapter and block numbers you can cite. Use specific words: names, places, objects, distinctive phrases. Search several times with different words if the first try misses.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Words to look for' },
        book_id: { type: 'string', description: 'Limit to one book (optional)' },
        limit: { type: 'integer', description: 'Max passages, default 8, max 15' },
      },
      required: ['query'],
    },
  },
  {
    name: 'read_chapter',
    description: 'Read the text of one chapter (1-based chapter number). Each paragraph is prefixed with its block number for citations. Long chapters are cut; use start_block to continue.',
    input_schema: {
      type: 'object',
      properties: { book_id: { type: 'string' }, chapter: { type: 'integer' }, start_block: { type: 'integer' } },
      required: ['book_id', 'chapter'],
    },
  },
  {
    name: 'table_of_contents',
    description: 'Chapter titles of a book (1-based numbers). Use from/to for very long books.',
    input_schema: {
      type: 'object',
      properties: { book_id: { type: 'string' }, from: { type: 'integer' }, to: { type: 'integer' } },
      required: ['book_id'],
    },
  },
];

/**
 * Runs tools against the local library.
 * ctx: { metas, scope (bookId|null), spoilerFree }
 */
export async function runTool(name, input, ctx) {
  const metas = ctx.metas;
  const byId = new Map(metas.map((m) => [m.id, m]));
  const limitCh = (m) => (ctx.spoilerFree ? Math.max(0, m.progress?.ch || 0) : null); // 0-based last readable chapter
  const pick = (id) => {
    const m = byId.get(id) || metas.find((x) => x.title.toLowerCase() === String(id || '').toLowerCase());
    if (!m) throw new Error(`No book with id “${id}”. Call list_books to see ids.`);
    if (m.fetched === false) throw new Error(`“${m.title}” hasn’t been downloaded yet. The reader has to open it once first.`);
    return m;
  };
  switch (name) {
    case 'list_books':
      return metas.map((m) => ({
        book_id: m.id,
        title: m.title,
        author: m.author || undefined,
        chapters: m.chapterCount || undefined,
        reader_is_on_chapter: (m.progress?.ch || 0) + 1,
        available: m.fetched !== false,
        in_scope: !ctx.scope || ctx.scope === m.id,
      }));
    case 'search_library': {
      const books = (input.book_id ? [pick(input.book_id)] : ctx.scope ? [pick(ctx.scope)] : metas.filter((m) => m.fetched !== false)).slice(0, 60);
      let hits = [];
      for (const m of books) {
        const idx = await bookIndex(m.id);
        if (!idx) continue;
        for (const [s, p] of bm25(idx, input.query || '', limitCh(m))) hits.push([s, m, p, idx]);
      }
      hits.sort((a, b) => b[0] - a[0]);
      hits = hits.slice(0, Math.min(15, input.limit || 8));
      if (!hits.length) return { results: [], note: 'No matches. Try other words, a shorter query, or read_chapter.' + (ctx.spoilerFree ? ' Spoiler-free mode hides chapters past where the reader is.' : '') };
      return {
        results: hits.map(([s, m, p, idx]) => ({ book_id: m.id, title: m.title, chapter: p.ch + 1, chapter_title: idx.chapters[p.ch]?.title, block: p.b, text: p.text.slice(0, 1200) })),
      };
    }
    case 'read_chapter': {
      const m = pick(input.book_id || ctx.scope);
      const c = (input.chapter | 0) - 1;
      const lim = limitCh(m);
      if (lim != null && c > lim) return { error: `Spoiler-free mode: the reader is on chapter ${lim + 1}, so chapter ${c + 1} is off limits.` };
      const idx = await bookIndex(m.id);
      const ch = idx?.chapters[c];
      if (!ch) return { error: `Chapter ${c + 1} doesn’t exist; the book has ${idx?.chapters.length} chapters.` };
      let text = '';
      let next = null;
      for (let i = Math.max(0, input.start_block | 0); i < ch.blocks.length; i++) {
        const bl = ch.blocks[i];
        if (!bl.x) continue;
        if (text.length > 14000) {
          next = i;
          break;
        }
        text += `[${i}] ${bl.x}\n`;
      }
      return { book_id: m.id, title: m.title, chapter: c + 1, chapter_title: ch.title, text, continue_from_block: next };
    }
    case 'table_of_contents': {
      const m = pick(input.book_id || ctx.scope);
      const idx = await bookIndex(m.id);
      const lim = limitCh(m);
      const from = Math.max(1, input.from || 1);
      const to = Math.min(idx.chapters.length, input.to || from + 199, lim != null ? lim + 1 : Infinity);
      return { book_id: m.id, total_chapters: idx.chapters.length, chapters: idx.chapters.slice(from - 1, to).map((c, i) => `${from + i}. ${c.title}`) };
    }
    default:
      throw new Error('Unknown tool ' + name);
  }
}

/* ------------------------------------- agent loop ------------------------------------- */

function systemPrompt(ctx) {
  const scoped = ctx.scope && ctx.metas.find((m) => m.id === ctx.scope);
  return [
    'You are the reading companion inside Novelize, an e-reader. You answer questions about the books in the reader’s own library.',
    'Ground every claim about a book in text you retrieved with the tools. Search before answering; search again with different words if needed; read whole chapters when a question needs context.',
    'Cite sources inline right after the claim they support, using exactly this form: [[cite:BOOK_ID:CHAPTER:BLOCK]] where CHAPTER is the 1-based chapter number and BLOCK the block number from the tool output. Cite sparingly: one or two per point.',
    'If the library doesn’t contain the answer, say so plainly. Don’t invent plot details.',
    ctx.spoilerFree
      ? 'Spoiler-free mode is ON: the tools only expose chapters up to where the reader currently is. Never speculate about later events.'
      : 'Spoiler-free mode is off: you may discuss the whole book.',
    scoped ? `The reader is asking about “${scoped.title}” (book_id ${scoped.id}). Assume questions refer to it.` : 'Questions may span the whole library.',
    'Be concise and warm. Use short paragraphs or bullet lists. No headings.',
  ].join('\n');
}

const toolsOpenAI = () => TOOLS.map((t) => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.input_schema } }));

async function callAnthropic(cfg, system, messages) {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': cfg.apiKey,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({ model: cfg.model, max_tokens: 1600, system, tools: TOOLS, messages }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message || `Claude API error ${r.status}`);
  return j;
}

async function callOpenAI(cfg, messages) {
  const base = (cfg.baseUrl || PROVIDERS.openai.base).replace(/\/+$/, '');
  const r = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cfg.apiKey ? { authorization: `Bearer ${cfg.apiKey}` } : {}) },
    body: JSON.stringify({ model: cfg.model, messages, tools: toolsOpenAI(), max_tokens: 1600 }),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j?.error?.message || `API error ${r.status}`);
  return j;
}

/**
 * Ask a question. `history` is [{role:'user'|'assistant', text}] of earlier turns.
 * onStep({kind:'tool', name, input, summary}) is called as the agent works.
 * Returns the final answer text.
 */
export async function ask(cfg, ctx, history, question, onStep) {
  const system = systemPrompt(ctx);
  const MAX_ROUNDS = 10;
  const describe = (name, input, out) => {
    if (name === 'search_library') return `Searched “${input.query}”${out?.results ? `, ${out.results.length} passage${out.results.length === 1 ? '' : 's'}` : ''}`;
    if (name === 'read_chapter') return `Read chapter ${input.chapter}${out?.title ? ` of ${out.title}` : ''}`;
    if (name === 'table_of_contents') return `Looked at the contents${out?.total_chapters ? ` (${out.total_chapters} chapters)` : ''}`;
    if (name === 'list_books') return 'Checked your shelf';
    return name;
  };
  const exec = async (name, input) => {
    let out;
    try {
      out = await runTool(name, input || {}, ctx);
    } catch (e) {
      out = { error: e.message };
    }
    onStep?.({ kind: 'tool', name, input, summary: describe(name, input || {}, out) });
    return out;
  };

  if (cfg.provider === 'anthropic') {
    const messages = [...history.map((h) => ({ role: h.role, content: h.text })), { role: 'user', content: question }];
    for (let round = 0; round < MAX_ROUNDS; round++) {
      const res = await callAnthropic(cfg, system, messages);
      messages.push({ role: 'assistant', content: res.content });
      const uses = res.content.filter((c) => c.type === 'tool_use');
      if (res.stop_reason !== 'tool_use' || !uses.length) return res.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
      const results = [];
      for (const u of uses) results.push({ type: 'tool_result', tool_use_id: u.id, content: JSON.stringify(await exec(u.name, u.input)) });
      messages.push({ role: 'user', content: results });
    }
    throw new Error('The assistant took too many steps. Try a narrower question.');
  }

  const messages = [{ role: 'system', content: system }, ...history.map((h) => ({ role: h.role, content: h.text })), { role: 'user', content: question }];
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const res = await callOpenAI(cfg, messages);
    const msg = res.choices?.[0]?.message;
    if (!msg) throw new Error('The model returned an empty answer.');
    messages.push(msg);
    const calls = msg.tool_calls || [];
    if (!calls.length) return (msg.content || '').trim();
    for (const c of calls) {
      let input = {};
      try {
        input = JSON.parse(c.function?.arguments || '{}');
      } catch {}
      messages.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(await exec(c.function?.name, input)) });
    }
  }
  throw new Error('The assistant took too many steps. Try a narrower question.');
}
