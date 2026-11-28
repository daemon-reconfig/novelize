'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as store from '@/lib/store';
import { Engine } from '@/lib/engine';
import { applySettings } from '@/lib/settings';
import { translateTexts } from '@/lib/translate';
import { IBack, IBook, IChevDown, IChevL, IChevR, IEdit, IGlobe, IList, IMore, IType } from './Icons';
import { ReadTab, DisplayTab, TranslateTab, MoreTab } from './SheetTabs';
import { TocModal, TermsModal } from './Modals';

export default function Reader({ id, settings, setSettings, onExit, toast, onMetaChange }) {
  const rootRef = useRef(null);
  const flowRef = useRef(null);
  const pagerRef = useRef(null);
  const colsRef = useRef(null);
  const pageInfoRef = useRef(null);
  const engineRef = useRef(null);
  const [book, setBook] = useState(null);
  const [meta, setMeta] = useState(null);
  const [pos, setPos] = useState({ ch: 0, b: -1, pct: 0 });
  const [ui, setUi] = useState(false);
  const [tab, setTab] = useState('read');
  const [modal, setModal] = useState(null);
  const [trBusy, setTrBusy] = useState(null);
  const [bulk, setBulk] = useState(null);
  const [sel, setSel] = useState(null);
  const [speaking, setSpeaking] = useState(false);
  const trMem = useRef(new Map());
  const trInflight = useRef(new Map());
  const sRef = useRef(settings);
  sRef.current = settings;
  const uiRef = useRef(ui);
  uiRef.current = ui;
  const modalRef = useRef(modal);
  modalRef.current = modal;
  const bookRef = useRef(null);
  bookRef.current = book;

  /* ------------------------------ load book ------------------------------ */
  useEffect(() => {
    let alive = true;
    (async () => {
      const [b, m] = await Promise.all([store.get('books', id), store.get('meta', id)]);
      if (!alive) return;
      if (!b || !m) {
        toast('That book is not in your library.');
        onExit();
        return;
      }
      setBook(b);
      setMeta(m);
      store.updateMeta(id, { lastRead: Date.now() });
    })();
    return () => {
      alive = false;
    };
  }, [id]); // eslint-disable-line

  /* ------------------------------ translation ------------------------------ */
  const trKey = (ch, lang = sRef.current.trLang) => `${id}|${ch}|${lang}`;

  const ensureTr = useCallback(
    async (ch, prefetch = false) => {
      const s = sRef.current;
      const bk = bookRef.current;
      if (!s.trOn || !bk || ch < 0 || ch >= bk.chapters.length) return;
      const key = trKey(ch, s.trLang);
      if (trMem.current.has(key)) {
        if (!prefetch && s.trAhead) ensureTr(ch + 1, true);
        return;
      }
      if (trInflight.current.has(key)) return trInflight.current.get(key);
      const job = (async () => {
        let tr = await store.get('tr', key);
        if (!tr) {
          if (!prefetch) setTrBusy({ ch, p: 0 });
          const chap = bk.chapters[ch];
          const texts = [chap.title, ...chap.blocks.map((b) => b.x || '')];
          const out = await translateTexts(texts, s.trLang, s.trEngine, (p) => !prefetch && setTrBusy({ ch, p }));
          tr = { title: out[0], blocks: out.slice(1) };
          await store.put('tr', key, tr);
        }
        trMem.current.set(key, tr);
        const now = sRef.current;
        if (now.trOn && now.trLang === s.trLang) engineRef.current?.rerenderChapter(ch);
      })()
        .catch((e) => !prefetch && toast('Translation failed: ' + (e?.message || e)))
        .finally(() => {
          trInflight.current.delete(key);
          if (!prefetch) setTrBusy((b) => (b && b.ch === ch ? null : b));
        });
      trInflight.current.set(key, job);
      await job;
      if (!prefetch && s.trAhead) ensureTr(ch + 1, true);
    },
    [id] // eslint-disable-line
  );
  const ensureTrRef = useRef(ensureTr);
  ensureTrRef.current = ensureTr;

  /* ------------------------------- position save ------------------------------- */
  const saveT = useRef(0);
  const savePos = useCallback(
    (p) => {
      clearTimeout(saveT.current);
      saveT.current = setTimeout(() => {
        store.updateMeta(id, { progress: { ch: p.ch, b: p.b, pct: p.pct || 0 }, lastRead: Date.now() });
      }, 700);
    },
    [id]
  );

  /* ------------------------------- tap handling ------------------------------- */
  const handleTap = (x, y) => {
    if (uiRef.current) return setUi(false);
    const e = engineRef.current;
    const W = innerWidth, H = innerHeight;
    if (sRef.current.mode === 'paged') {
      if (x < W * 0.3) return e.prevPage();
      if (x > W * 0.7) return e.nextPage();
      return setUi(true);
    }
    if (sRef.current.tapZones) {
      if (y < H * 0.25) return e.scrollPage(-1);
      if (y > H * 0.75) return e.scrollPage(1);
    }
    setUi(true);
  };
  const tapRef = useRef(handleTap);
  tapRef.current = handleTap;

  /* --------------------------------- engine --------------------------------- */
  useEffect(() => {
    if (!book || !meta) return;
    applySettings(sRef.current);
    const e = new Engine({
      root: rootRef.current,
      flow: flowRef.current,
      pager: pagerRef.current,
      cols: colsRef.current,
      pageInfo: pageInfoRef.current,
      getTr: (ch) => (sRef.current.trOn ? trMem.current.get(trKey(ch)) || null : null),
      onPos: (p) => {
        setPos(p);
        savePos(p);
      },
      onTap: (x, y) => tapRef.current(x, y),
      onChapterShown: (ch) => ensureTrRef.current(ch),
    });
    engineRef.current = e;
    e.s = sRef.current;
    e.mode = sRef.current.mode;
    e.setBook(book);
    e.setTerms(meta.terms || []);
    const p = meta.progress || {};
    e.open(p.ch || 0, p.b ?? -1);
    return () => {
      e.destroy();
      engineRef.current = null;
      document.body.classList.remove('paged', 'ui');
    };
  }, [book]); // eslint-disable-line

  useEffect(() => {
    const e = engineRef.current;
    if (!e) return;
    applySettings(settings);
    e.setSettings(settings);
  }, [settings]);

  useEffect(() => {
    document.body.classList.toggle('ui', ui);
    if (!ui) setSel(null);
  }, [ui]);

  /* ------------------------------- terms ------------------------------- */
  const saveTerms = async (terms) => {
    const m = await store.updateMeta(id, { terms });
    setMeta(m);
    onMetaChange?.();
    const e = engineRef.current;
    e.setTerms(terms);
    const p = e.lastPos || e.getPos();
    e.open(p.ch, p.b);
  };

  /* ------------------------------- selection chip ------------------------------- */
  useEffect(() => {
    let t;
    const onSel = () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const s = getSelection();
        const text = s?.toString().trim();
        if (!text || text.length > 60 || text.includes('\n') || !s.rangeCount) return setSel(null);
        const node = s.anchorNode;
        const host = sRef.current.mode === 'paged' ? colsRef.current : flowRef.current;
        if (!host?.contains(node)) return setSel(null);
        const r = s.getRangeAt(0).getBoundingClientRect();
        setSel({ text, x: Math.min(innerWidth - 70, Math.max(70, r.left + r.width / 2)), y: r.bottom + 64 > innerHeight ? Math.max(10, r.top - 54) : r.bottom + 14 });
      }, 250);
    };
    document.addEventListener('selectionchange', onSel);
    return () => document.removeEventListener('selectionchange', onSel);
  }, []);

  /* ------------------------------- keyboard ------------------------------- */
  useEffect(() => {
    const onKey = (ev) => {
      if (ev.target.closest?.('input, textarea, select')) return;
      if (modalRef.current) {
        if (ev.key === 'Escape') setModal(null);
        return;
      }
      const e = engineRef.current;
      if (!e) return;
      const paged = sRef.current.mode === 'paged';
      if (ev.key === 'Escape') setUi(false);
      else if (ev.key === 'm' || ev.key === 'Enter') setUi((u) => !u);
      else if (ev.key === 't') setModal({ type: 'toc' });
      else if (paged && ['ArrowRight', 'PageDown', ' ', 'ArrowDown'].includes(ev.key)) (ev.preventDefault(), e.nextPage());
      else if (paged && ['ArrowLeft', 'PageUp', 'ArrowUp'].includes(ev.key)) (ev.preventDefault(), e.prevPage());
      else if (!paged && ev.key === 'ArrowRight') e.nextChapter();
      else if (!paged && ev.key === 'ArrowLeft') e.prevChapter();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  /* ------------------------------- wake lock ------------------------------- */
  useEffect(() => {
    if (!settings.wake || !('wakeLock' in navigator)) return;
    let lock = null;
    const get = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {}
    };
    get();
    const vis = () => document.visibilityState === 'visible' && get();
    document.addEventListener('visibilitychange', vis);
    return () => {
      document.removeEventListener('visibilitychange', vis);
      lock?.release?.();
    };
  }, [settings.wake]);

  /* ------------------------------- read aloud ------------------------------- */
  const tts = useRef({ on: false, ch: 0, b: 0 });
  const speakBlock = () => {
    const t = tts.current;
    const bk = bookRef.current;
    const e = engineRef.current;
    if (!t.on || !bk || !e) return;
    let chap = bk.chapters[t.ch];
    if (t.b >= chap.blocks.length) {
      if (t.ch + 1 >= bk.chapters.length) return stopTts();
      t.ch++;
      t.b = 0;
      chap = bk.chapters[t.ch];
      ensureTrRef.current(t.ch);
    }
    const blk = chap.blocks[t.b];
    if (!blk || !blk.x) {
      t.b++;
      return speakBlock();
    }
    let text = e.displayText(t.ch, t.b);
    if (e.termRe) text = text.replace(e.termRe, (m) => e.termMap.get(m.toLowerCase()) || m);
    e.highlight(t.ch, t.b);
    const parts = text.match(/[^.!?。！？]{1,220}[.!?。！？"”']*\s*|.{1,220}/gs) || [text];
    let k = 0;
    const s = sRef.current;
    const voices = speechSynthesis.getVoices();
    const voice = voices.find((v) => v.voiceURI === s.ttsVoice);
    const next = () => {
      if (!tts.current.on) return;
      if (k >= parts.length) {
        t.b++;
        return speakBlock();
      }
      const u = new SpeechSynthesisUtterance(parts[k++]);
      u.rate = sRef.current.ttsRate;
      if (voice) u.voice = voice;
      else if (s.trOn) u.lang = s.trLang;
      u.onend = next;
      u.onerror = (ev) => {
        if (ev.error !== 'interrupted' && ev.error !== 'canceled') next();
      };
      speechSynthesis.speak(u);
    };
    next();
  };
  const startTts = () => {
    if (!('speechSynthesis' in window)) return toast('Read-aloud is not supported in this browser.');
    const p = engineRef.current.lastPos || engineRef.current.getPos();
    speechSynthesis.cancel();
    tts.current = { on: true, ch: p.ch, b: Math.max(0, p.b) };
    setSpeaking(true);
    speakBlock();
  };
  function stopTts() {
    tts.current.on = false;
    try {
      speechSynthesis.cancel();
    } catch {}
    engineRef.current?.highlight(null);
    setSpeaking(false);
  }
  useEffect(() => () => stopTts(), []); // eslint-disable-line

  /* ------------------------------- actions ------------------------------- */
  const n = book?.chapters.length || 0;
  const go = (ch, b = -1) => {
    engineRef.current?.open(ch, b);
  };
  const preTranslate = async (count = 10) => {
    if (!settings.trOn) setSettings({ trOn: true });
    const start = pos.ch;
    const end = Math.min(n, start + count);
    for (let c = start; c < end; c++) {
      setBulk({ done: c - start, total: end - start });
      await ensureTrRef.current(c, true);
    }
    setBulk(null);
    toast(`Translated chapters ${start + 1}–${end}.`);
  };
  const clearTr = async () => {
    await store.delPrefix('tr', id + '|');
    trMem.current.clear();
    const e = engineRef.current;
    const p = e.lastPos || e.getPos();
    e.open(p.ch, p.b);
    toast('Cached translations cleared for this book.');
  };
  const toggleShare = async () => {
    const m = await store.updateMeta(id, (m) => ({ shared: !m.shared }));
    setMeta(m);
    onMetaChange?.();
    toast(m.shared ? 'Shared with the community library while the app is open.' : 'No longer shared.');
  };

  const chTitle = book ? engineRef.current?.chapterTitle(pos.ch) || book.chapters[pos.ch]?.title : '';
  const coverURL = meta?.cover || null;

  return (
    <div ref={rootRef} className="reader">
      <div id="flow" ref={flowRef} />
      <div id="pager" ref={pagerRef} hidden>
        <div id="cols" ref={colsRef} />
        <div id="pageInfo" ref={pageInfoRef} />
      </div>
      <div id="dim" />
      {settings.progressBar && book && <div id="progress" style={{ width: `${Math.min(100, pos.pct || 0)}%` }} />}

      {!book && <div className="empty" style={{ paddingTop: '40vh' }}>Opening…</div>}

      {(trBusy || bulk) && (
        <div id="pill" className="ui-layer">
          <i className="spin" />
          {bulk ? `Translating ${bulk.done + 1}/${bulk.total}…` : `Translating… ${Math.round((trBusy.p || 0) * 100)}%`}
        </div>
      )}

      {sel && (
        <button
          id="selchip"
          className="ui-layer"
          style={{ left: sel.x, top: sel.y }}
          onClick={() => {
            setModal({ type: 'terms', add: sel.text });
            getSelection()?.removeAllRanges();
            setSel(null);
          }}
        >
          + Add as term
        </button>
      )}

      <header id="topbar" className="ui-layer">
        <button className="icon-btn" onClick={onExit} aria-label="Library">
          <IBack />
        </button>
        <div className="t">
          <b>{meta?.title}</b>
          <span>{chTitle}</span>
        </div>
        <button className="icon-btn" onClick={() => setModal({ type: 'toc' })} aria-label="Contents">
          <IList />
        </button>
      </header>

      <div id="sheet" className="ui-layer" aria-hidden={!ui}>
        <button className="sheet-close" onClick={() => setUi(false)} aria-label="Hide controls">
          <IChevDown />
        </button>
        <div className="sheet-body">
          {book && tab === 'read' && (
            <ReadTab
              pos={pos}
              n={n}
              meta={meta}
              coverURL={coverURL}
              speaking={speaking}
              onPrev={() => engineRef.current.prevChapter()}
              onNext={() => engineRef.current.nextChapter()}
              onJump={(ch) => go(ch)}
              onToc={() => setModal({ type: 'toc' })}
              onTerms={() => setModal({ type: 'terms' })}
              onLibrary={onExit}
              onTts={() => (speaking ? stopTts() : startTts())}
            />
          )}
          {tab === 'display' && <DisplayTab s={settings} set={setSettings} />}
          {tab === 'translate' && <TranslateTab s={settings} set={setSettings} onPre={() => preTranslate(10)} onClear={clearTr} busy={!!bulk} />}
          {tab === 'more' && (
            <MoreTab
              s={settings}
              set={setSettings}
              speaking={speaking}
              onTts={() => (speaking ? stopTts() : startTts())}
              shared={!!meta?.shared}
              onShare={toggleShare}
            />
          )}
        </div>
        <nav className="tabs">
          {[
            ['read', 'Read', <IBook key="i" />],
            ['display', 'Display', <IType key="i" />],
            ['translate', 'Translate', <IGlobe key="i" />],
            ['more', 'Settings', <IMore key="i" />],
          ].map(([k, label, icon]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {icon}
              {label}
            </button>
          ))}
        </nav>
      </div>

      {modal?.type === 'toc' && book && (
        <TocModal
          book={book}
          current={pos.ch}
          titleOf={(i) => engineRef.current?.chapterTitle(i) || book.chapters[i].title}
          onPick={(i) => {
            setModal(null);
            setUi(false);
            go(i);
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal?.type === 'terms' && meta && (
        <TermsModal
          terms={meta.terms || []}
          add={modal.add}
          onSave={(t) => {
            saveTerms(t);
            setModal(null);
            toast('Terms saved.');
          }}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
