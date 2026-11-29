export const THEMES = {
  ink: { name: 'Ink', bg: '#151a2e', fg: '#d8dbe6', term: '#f2b544' },
  paper: { name: 'Paper', bg: '#f7f7f4', fg: '#22242b', term: '#8a5a00' },
  sepia: { name: 'Sepia', bg: '#f3e8cf', fg: '#4b3a26', term: '#24170a' },
  mint: { name: 'Mint', bg: '#dce9dc', fg: '#22311f', term: '#0b1a08' },
  dusk: { name: 'Dusk', bg: '#2b2633', fg: '#d9d3e2', term: '#ffffff' },
  slate: { name: 'Slate', bg: '#232830', fg: '#cfd6de', term: '#ffffff' },
  dark: { name: 'Dark', bg: '#141619', fg: '#d4d4d4', term: '#ffffff' },
  black: { name: 'Black', bg: '#000000', fg: '#e4e4e4', term: '#ffffff' },
  night: { name: 'Night', bg: '#000000', fg: '#b48a4a', term: '#e8b45c' },
};

export const FONTS = {
  literata: { label: 'Literata', css: "'Literata', Georgia, serif", g: 'Literata:opsz,wght@7..72,300..700' },
  nunito: { label: 'Nunito', css: "'Nunito', system-ui, sans-serif", g: 'Nunito:wght@400;700' },
  system: { label: 'System sans', css: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" },
  inter: { label: 'Inter', css: "'Inter', system-ui, sans-serif", g: 'Inter:wght@400;700' },
  atkinson: { label: 'Atkinson Hyperlegible', css: "'Atkinson Hyperlegible', system-ui, sans-serif", g: 'Atkinson+Hyperlegible:wght@400;700' },
  serif: { label: 'System serif', css: "'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif" },
  merriweather: { label: 'Merriweather', css: "'Merriweather', Georgia, serif", g: 'Merriweather:wght@400;700' },
  lora: { label: 'Lora', css: "'Lora', Georgia, serif", g: 'Lora:wght@400;700' },
  noto: { label: 'Noto Sans (all scripts)', css: "'Noto Sans', 'Noto Sans Devanagari', 'Noto Sans SC', system-ui, sans-serif", g: 'Noto+Sans:wght@400;700&family=Noto+Sans+Devanagari:wght@400;700' },
  mono: { label: 'Monospace', css: "ui-monospace, 'SF Mono', Menlo, Consolas, monospace" },
};

export const DEFAULTS = {
  theme: 'ink',
  custom: { bg: '#1b2030', fg: '#e0e2ea', term: '#f2b544' },
  font: 'literata',
  fs: 20,
  lh: 1.7,
  ps: 1,
  mx: 22,
  mw: 680,
  weight: 400,
  align: 'left',
  indent: false,
  mode: 'scroll', // scroll | chapter | paged
  bright: 100,
  hl: true,
  tapZones: false,
  progressBar: true,
  trOn: false,
  trLang: 'en',
  trShow: 'tr', // tr | both
  trEngine: 'google',
  trAhead: true,
  ttsRate: 1,
  ttsVoice: '',
  wake: false,
  nick: '',
};

const KEY = 'novelize.settings.v2';

export function loadSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) return { ...DEFAULTS, ...s, custom: { ...DEFAULTS.custom, ...(s.custom || {}) } };
  } catch {}
  const s = { ...DEFAULTS };
  if (typeof matchMedia !== 'undefined' && matchMedia('(prefers-color-scheme: light)').matches) s.theme = 'paper';
  if (typeof innerWidth !== 'undefined' && innerWidth > 900) s.fs = 19;
  return s;
}

export function saveSettings(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}

export function themeColors(s) {
  return s.theme === 'custom' ? s.custom : THEMES[s.theme] || THEMES.ink;
}

function luminance(hex) {
  const m = hex.replace('#', '').match(/.{2}/g);
  if (!m) return 0;
  const [r, g, b] = m.map((x) => parseInt(x, 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const loadedFonts = new Set();
function ensureFont(key) {
  const f = FONTS[key];
  if (!f?.g || loadedFonts.has(key)) return;
  loadedFonts.add(key);
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = `https://fonts.googleapis.com/css2?family=${f.g}&display=swap`;
  document.head.appendChild(l);
}

export function applySettings(s) {
  const r = document.documentElement.style;
  const c = themeColors(s);
  ensureFont(s.font);
  r.setProperty('--bg', c.bg);
  r.setProperty('--fg', c.fg);
  r.setProperty('--term', c.term);
  r.setProperty('--font', (FONTS[s.font] || FONTS.literata).css);
  r.setProperty('--fs', s.fs + 'px');
  r.setProperty('--lh', String(s.lh));
  r.setProperty('--ps', s.ps + 'em');
  r.setProperty('--mx', s.mx + 'px');
  r.setProperty('--mw', s.mw + 'px');
  r.setProperty('--fw', String(s.weight));
  r.setProperty('--align', s.align);
  r.setProperty('--indent', s.indent ? '1.6em' : '0');
  r.setProperty('--hy', s.align === 'justify' ? 'auto' : 'manual');
  r.setProperty('--dim', String(1 - s.bright / 100));
  const dark = luminance(c.bg) < 0.25;
  document.body.classList.toggle('ui-dark', dark);
  document.body.classList.toggle('ui-light', !dark);
  document.body.classList.toggle('hl', !!s.hl);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', c.bg);
}
