// Free, key-less machine translation straight from the browser.
//  - google: translate.googleapis.com "gtx" endpoint (best quality, batched)
//  - mymemory: api.mymemory.translated.net (fallback, slower, daily quota)

export const LANGS = [
  ['en', 'English'], ['hi', 'Hindi'], ['bn', 'Bengali'], ['ta', 'Tamil'], ['te', 'Telugu'], ['mr', 'Marathi'],
  ['gu', 'Gujarati'], ['kn', 'Kannada'], ['ml', 'Malayalam'], ['pa', 'Punjabi'], ['ur', 'Urdu'],
  ['es', 'Spanish'], ['fr', 'French'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'], ['ru', 'Russian'],
  ['uk', 'Ukrainian'], ['pl', 'Polish'], ['nl', 'Dutch'], ['sv', 'Swedish'], ['tr', 'Turkish'], ['ar', 'Arabic'],
  ['fa', 'Persian'], ['he', 'Hebrew'], ['zh-CN', 'Chinese (Simplified)'], ['zh-TW', 'Chinese (Traditional)'],
  ['ja', 'Japanese'], ['ko', 'Korean'], ['vi', 'Vietnamese'], ['th', 'Thai'], ['id', 'Indonesian'], ['ms', 'Malay'],
  ['fil', 'Filipino'], ['el', 'Greek'], ['cs', 'Czech'], ['ro', 'Romanian'], ['hu', 'Hungarian'], ['fi', 'Finnish'],
  ['da', 'Danish'], ['no', 'Norwegian'], ['sw', 'Swahili'],
];

const enc = encodeURIComponent;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function splitSentences(text, max) {
  const parts = text.match(/[^.!?。！？]+[.!?。！？]*\s*/g) || [text];
  const out = [];
  let cur = '';
  for (const p of parts) {
    if (enc(cur + p).length > max && cur) {
      out.push(cur);
      cur = '';
    }
    if (enc(p).length > max) {
      // hard split very long "sentences"
      for (let i = 0; i < p.length; i += 300) out.push(p.slice(i, i + 300));
    } else cur += p;
  }
  if (cur) out.push(cur);
  return out;
}

async function google(q, tl) {
  if (enc(q).length > 7000) {
    const pieces = splitSentences(q, 6000);
    const res = [];
    for (const p of pieces) res.push(await google(p, tl));
    return res.join(' ');
  }
  const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${enc(tl)}&dt=t&q=${enc(q)}`;
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch(url);
      if (r.status === 429 || r.status >= 500) {
        lastErr = new Error('Google translate is rate limiting (' + r.status + ')');
        await sleep(1200 * (attempt + 1));
        continue;
      }
      if (!r.ok) throw new Error('Google translate failed: ' + r.status);
      const j = await r.json();
      return (j[0] || []).map((s) => s[0] || '').join('');
    } catch (e) {
      lastErr = e;
      await sleep(600 * (attempt + 1));
    }
  }
  throw lastErr;
}

async function myMemory(q, tl) {
  const pieces = splitSentences(q, 450);
  const out = [];
  for (const p of pieces) {
    const r = await fetch(`https://api.mymemory.translated.net/get?q=${enc(p)}&langpair=Autodetect|${enc(tl)}`);
    if (!r.ok) throw new Error('MyMemory failed: ' + r.status);
    const j = await r.json();
    if (j.responseStatus && j.responseStatus !== 200 && j.responseStatus !== '200') throw new Error(j.responseDetails || 'MyMemory error');
    out.push(j.responseData?.translatedText || p);
  }
  return out.join(' ');
}

async function pool(items, n, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      await fn(items[k], k);
    }
  });
  await Promise.all(workers);
}

async function translateGroup(arr, tl, engine) {
  if (engine === 'google') {
    try {
      if (arr.length === 1) return [await google(arr[0], tl)];
      const res = await google(arr.join('\n'), tl);
      const parts = res.split('\n').map((s) => s.trim());
      if (parts.length === arr.length) return parts;
      const out = [];
      for (const a of arr) out.push(await google(a, tl));
      return out;
    } catch (e) {
      console.warn('google failed, falling back to MyMemory', e);
    }
  }
  const out = new Array(arr.length);
  await pool(arr, 2, async (a, k) => (out[k] = await myMemory(a, tl)));
  return out;
}

/** Translate an array of strings, preserving order. Empty entries stay empty. */
export async function translateTexts(texts, tl, engine = 'google', onProgress) {
  const out = texts.map(() => '');
  const items = [];
  texts.forEach((t, i) => t && t.trim() && items.push([i, t.replace(/\s*\n\s*/g, ' ')]));
  const groups = [];
  let g = [], len = 0;
  for (const it of items) {
    const l = enc(it[1]).length + 3;
    if (g.length && (len + l > 5000 || g.length >= 40)) {
      groups.push(g);
      g = [];
      len = 0;
    }
    g.push(it);
    len += l;
  }
  if (g.length) groups.push(g);
  let done = 0;
  await pool(groups, 3, async (grp) => {
    const res = await translateGroup(grp.map((x) => x[1]), tl, engine);
    grp.forEach(([i], k) => (out[i] = res[k] || texts[i]));
    done += grp.length;
    onProgress?.(done / Math.max(1, items.length));
  });
  return out;
}
