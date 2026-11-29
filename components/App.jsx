'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as store from '@/lib/store';
import { applySettings, loadSettings, saveSettings } from '@/lib/settings';
import { detectType, hashFile, makeThumb, parseFile, BASE } from '@/lib/parsers';
import { Community as CommunityNet } from '@/lib/p2p';
import Library from './Library';
import Community from './Community';
import Reader from './Reader';
import { ILogo } from './Icons';

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  if (h.startsWith('read/')) return { view: 'read', id: decodeURIComponent(h.slice(5)) };
  if (h.startsWith('community')) return { view: 'community' };
  return { view: 'library' };
}

export default function App() {
  const [settings, setRaw] = useState(loadSettings);
  const setSettings = useCallback((patch) => {
    setRaw((s) => {
      const n = { ...s, ...(typeof patch === 'function' ? patch(s) : patch) };
      saveSettings(n);
      return n;
    });
  }, []);
  useEffect(() => applySettings(settings), [settings]);

  const [route, setRoute] = useState(parseHash);
  useEffect(() => {
    const on = () => setRoute(parseHash());
    addEventListener('hashchange', on);
    return () => removeEventListener('hashchange', on);
  }, []);
  const nav = (h) => {
    location.hash = h;
  };

  const [metas, setMetas] = useState([]);
  const refresh = useCallback(async () => {
    const all = await store.all('meta');
    all.sort((a, b) => (b.lastRead || b.added) - (a.lastRead || a.added));
    setMetas(all);
    return all;
  }, []);
  useEffect(() => {
    refresh();
    store.persist();
  }, [refresh, route.view]);

  const [toastMsg, setToastMsg] = useState(null);
  const toastT = useRef(0);
  const toast = useCallback((m) => {
    setToastMsg(m);
    clearTimeout(toastT.current);
    toastT.current = setTimeout(() => setToastMsg(null), 3800);
  }, []);

  /* ------------------------------ importing ------------------------------ */
  const [loading, setLoading] = useState(null);
  const importFile = useCallback(
    async (file, extra = {}) => {
      const type = detectType(file);
      if (!type) {
        toast(`“${file.name}” isn’t a PDF, EPUB, TXT or HTML file.`);
        return null;
      }
      setLoading({ name: file.name, p: 0, msg: 'Checking…' });
      try {
        const id = await hashFile(file);
        if (await store.get('meta', id)) {
          toast(`“${file.name}” is already on your shelf.`);
          return id;
        }
        const book = await parseFile(file, (p, msg) => setLoading({ name: file.name, p, msg }));
        const thumb = await makeThumb(book.cover);
        const lengths = book.chapters.map((c) => c.blocks.reduce((x, b) => x + (b.x ? b.x.split(/\s+/).length : 0), 0));
        const words = lengths.reduce((a, b) => a + b, 0);
        await store.put('books', id, { id, chapters: book.chapters, images: book.images, file, fileName: file.name, fileType: file.type });
        await store.put('meta', id, {
          id,
          title: book.title || file.name,
          author: book.author || '',
          cover: thumb,
          type,
          size: file.size,
          words,
          lengths,
          chapterCount: book.chapters.length,
          added: Date.now(),
          lastRead: 0,
          progress: { ch: 0, b: -1, pct: 0 },
          shared: false,
          terms: [],
          ...extra,
        });
        return id;
      } catch (e) {
        console.error(e);
        toast(`Couldn't read “${file.name}”: ${e?.message || e}`);
        return null;
      } finally {
        setLoading(null);
      }
    },
    [toast]
  );
  const onFiles = async (files) => {
    let last = null;
    for (const f of files) last = (await importFile(f)) || last;
    await refresh();
    if (files.length === 1 && last) nav('/read/' + encodeURIComponent(last));
  };

  /* ------------------------------ community ------------------------------ */
  const [comm, setComm] = useState(null);
  const [tick, setTick] = useState(0);
  const commRef = useRef(null);
  const publish = useCallback(async (c, list) => {
    if (!c) return;
    const shared = list.filter((m) => m.shared).map((m) => ({ id: m.id, title: m.title, author: m.author, size: m.size, chapters: m.chapterCount, type: m.type, thumb: m.cover && m.cover.length < 12000 ? m.cover : null }));
    await c.publish(settings.nick || 'Anonymous reader', shared);
  }, [settings.nick]);
  useEffect(() => {
    publish(commRef.current, metas);
  }, [metas, publish]);

  const join = async ({ room, password }) => {
    const c = new CommunityNet({
      room,
      password,
      name: settings.nick,
      getSharedFile: async (id) => {
        const m = await store.get('meta', id);
        if (!m?.shared) return null;
        const b = await store.get('books', id);
        return b?.file || null;
      },
    });
    c.on(() => setTick((t) => t + 1));
    commRef.current = c;
    window.__novelizeCommunity = c;
    setComm(c);
    publish(c, metas);
    await c.start();
  };
  const leave = async () => {
    await commRef.current?.leave();
    commRef.current = null;
    setComm(null);
  };
  useEffect(() => () => commRef.current?.leave(), []);

  const download = async (id, onProgress) => {
    try {
      const file = await commRef.current.download(id, onProgress);
      const got = await importFile(file, { from: 'p2p' });
      await refresh();
      if (got) toast(`“${file.name}” is on your shelf.`);
      return true;
    } catch (e) {
      toast(e?.message || String(e));
      return false;
    }
  };

  const toggleShare = async (id) => {
    const m = await store.updateMeta(id, (m) => ({ shared: !m.shared }));
    await refresh();
    toast(m.shared ? `Lending “${m.title}” to the community.` : `Stopped lending “${m.title}”.`);
  };
  const del = async (id) => {
    await store.deleteBook(id);
    await refresh();
  };

  /* ------------------------------ drop anywhere ------------------------------ */
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    if (route.view === 'read') return;
    let depth = 0;
    const has = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
    const enter = (e) => has(e) && (depth++, setDragging(true));
    const leave = (e) => has(e) && --depth <= 0 && ((depth = 0), setDragging(false));
    const over = (e) => has(e) && e.preventDefault();
    const drop = (e) => {
      if (!has(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      if (e.dataTransfer.files.length) onFilesRef.current([...e.dataTransfer.files]);
    };
    addEventListener('dragenter', enter);
    addEventListener('dragleave', leave);
    addEventListener('dragover', over);
    addEventListener('drop', drop);
    return () => {
      removeEventListener('dragenter', enter);
      removeEventListener('dragleave', leave);
      removeEventListener('dragover', over);
      removeEventListener('drop', drop);
    };
  }, [route.view]);
  const onFilesRef = useRef(null);
  onFilesRef.current = onFiles;

  /* ------------------------------ render ------------------------------ */
  useEffect(() => {
    document.body.classList.toggle('lib-view', route.view !== 'read');
    if (route.view !== 'read') window.scrollTo(0, 0);
  }, [route.view]);

  useEffect(() => {
    if ('serviceWorker' in navigator && location.hostname !== 'localhost' && !location.search.includes('nosw')) {
      navigator.serviceWorker.register(`${BASE}/sw.js`).catch(() => {});
    }
  }, []);

  return (
    <>
      {route.view === 'read' ? (
        <Reader key={route.id} id={route.id} settings={settings} setSettings={setSettings} onExit={() => nav('/')} toast={toast} onMetaChange={refresh} />
      ) : (
        <div className="lib">
          <header className="masthead">
            <a className="wordmark" href="#/" aria-label="Novelize, your shelf">
              <ILogo />
              Novelize
            </a>
            <nav className="views" aria-label="Sections">
              <a href="#/" className={route.view === 'library' ? 'on' : ''} aria-current={route.view === 'library' ? 'page' : undefined}>
                Shelf
              </a>
              <a href="#/community" className={route.view === 'community' ? 'on' : ''} aria-current={route.view === 'community' ? 'page' : undefined}>
                Community
                {comm && <span className={'dot ' + comm.status} title={comm.status === 'online' ? 'You are online' : comm.status} />}
              </a>
            </nav>
          </header>
          {route.view === 'community' ? (
            <Community
              comm={comm}
              tick={tick}
              metas={metas}
              settings={settings}
              setSettings={setSettings}
              onJoin={join}
              onLeave={leave}
              onDownload={download}
              onOpen={(id) => nav('/read/' + encodeURIComponent(id))}
            />
          ) : (
            <Library
              metas={metas}
              loading={loading}
              onFiles={onFiles}
              onOpen={(id) => nav('/read/' + encodeURIComponent(id))}
              onDelete={del}
              onToggleShare={toggleShare}
              communityOn={!!comm}
              onCommunity={() => nav('/community')}
            />
          )}
        </div>
      )}
      {dragging && (
        <div className="dropzone" aria-hidden="true">
          <p>Drop to add to your shelf</p>
        </div>
      )}
      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      )}
    </>
  );
}
