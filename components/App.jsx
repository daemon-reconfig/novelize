'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import * as store from '@/lib/store';
import { applySettings, loadSettings, saveSettings } from '@/lib/settings';
import { BASE } from '@/lib/parsers';
import { ingestFile, evict } from '@/lib/ingest';
import { listSource, loadSources, parseLink, remoteId, saveSources, sourceLabel } from '@/lib/remote';
import { Community as CommunityNet } from '@/lib/p2p';
import Library from './Library';
import Community from './Community';
import Reader from './Reader';
import Ask from './Ask';
import { ILogo } from './Icons';

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [h, qs] = raw.split('?');
  const q = new URLSearchParams(qs || '');
  if (h.startsWith('read/')) {
    const jump = q.has('ch') ? { ch: +q.get('ch'), b: +(q.get('b') ?? -1) } : null;
    return { view: 'read', id: decodeURIComponent(h.slice(5)), jump };
  }
  if (h.startsWith('community')) return { view: 'community' };
  if (h.startsWith('ask')) return { view: 'ask', scope: h.slice(4) ? decodeURIComponent(h.slice(4)) : null };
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
  useEffect(() => {
    applySettings(settings);
  }, [settings]);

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
  const [chat, setChat] = useState([]);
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
      setLoading({ name: file.name, p: 0, msg: 'Checking…' });
      try {
        const r = await ingestFile(file, { extra, onProgress: (p, msg) => setLoading({ name: file.name, p, msg }) });
        if (r.existed) toast(`“${file.name}” is already on your shelf.`);
        return r.id;
      } catch (e) {
        console.error(e);
        toast(`Couldn’t read “${file.name}”: ${e?.message || e}`);
        return null;
      } finally {
        setLoading(null);
      }
    },
    [toast]
  );

  /* ------------------------------ linked folders ------------------------------ */
  const [sources, setSources] = useState(loadSources);
  const [linking, setLinking] = useState(null); // {msg} | {error}
  const syncSource = useCallback(
    async (src) => {
      setLinking({ msg: `Reading ${sourceLabel(src.kind)}…` });
      try {
        const res = await listSource(src, (msg) => setLinking({ msg }));
        let added = 0;
        for (const f of res.files) {
          const id = remoteId(src.id, f.key);
          if (await store.get('meta', id)) continue;
          const ext = (f.name.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || '';
          await store.put('meta', id, {
            id,
            title: f.unnamed ? 'Google Drive book' : f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' '),
            author: '',
            cover: null,
            type: ext === 'htm' || ext === 'xhtml' ? 'html' : ext === 'md' ? 'txt' : ext,
            size: f.size,
            chapterCount: 0,
            added: Date.now() + added,
            lastRead: 0,
            progress: { ch: 0, b: -1, pct: 0 },
            shared: false,
            terms: [],
            fetched: false,
            sourceId: src.id,
            remote: { kind: src.kind, url: src.url, name: f.name, path: f.path, ref: { ...f.ref, resourceKey: src.resourceKey || undefined } },
          });
          added++;
        }
        const next = { ...src, name: res.name || src.name, count: res.files.length, synced: Date.now() };
        setSources((list) => {
          const l = [...list.filter((x) => x.id !== src.id), next];
          saveSources(l);
          return l;
        });
        await refresh();
        setLinking(null);
        toast(res.files.length ? `${added ? `Added ${added} book${added === 1 ? '' : 's'}` : 'Already up to date'} from “${next.name}”.` : `No PDF, EPUB or TXT files in “${next.name}”.`);
        return true;
      } catch (e) {
        setLinking({ error: e?.message || String(e) });
        return false;
      }
    },
    [refresh, toast]
  );
  const linkFolder = async (raw) => {
    const p = parseLink(raw);
    if (!p) return setLinking({ error: 'Paste a Google Drive folder link or a MEGA folder link.' });
    const key = p.folderId || p.fileId || p.url.replace(/^https?:\/\//, '');
    const id = (p.kind.startsWith('gdrive') ? 'g' : 'm') + Math.abs([...key].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)).toString(36);
    const existing = sources.find((s) => s.id === id);
    return syncSource(existing || { ...p, id, name: sourceLabel(p.kind), count: 0 });
  };
  const unlinkSource = async (src) => {
    for (const m of metas) if (m.sourceId === src.id && !m.fetched) await store.deleteBook(m.id);
    setSources((list) => {
      const l = list.filter((x) => x.id !== src.id);
      saveSources(l);
      return l;
    });
    await refresh();
    toast(`Unlinked “${src.name}”. Books you already opened stay on your shelf.`);
  };
  const freeUp = async (id) => {
    const m = await evict(id);
    await refresh();
    toast(`Removed the stored copy of “${m.title}”. It will be fetched again when you open it.`);
  };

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
    const shared = list.filter((m) => m.shared && m.fetched !== false).map((m) => ({ id: m.hash || m.id, title: m.title, author: m.author, size: m.size, chapters: m.chapterCount, type: m.type, thumb: m.cover && m.cover.length < 12000 ? m.cover : null }));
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
        const m = (await store.get('meta', id)) || (await store.all('meta')).find((x) => x.hash === id);
        if (!m?.shared) return null;
        const b = await store.get('books', m.id);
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
        <Reader key={route.id + (route.jump ? `@${route.jump.ch}.${route.jump.b}` : '')} id={route.id} jump={route.jump} onAsk={(id) => nav('/ask/' + encodeURIComponent(id))} settings={settings} setSettings={setSettings} onExit={() => nav('/')} toast={toast} onMetaChange={refresh} />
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
              <a href="#/ask" className={route.view === 'ask' ? 'on' : ''} aria-current={route.view === 'ask' ? 'page' : undefined}>
                Ask
              </a>
              <a href="#/community" className={route.view === 'community' ? 'on' : ''} aria-current={route.view === 'community' ? 'page' : undefined}>
                Community
                {comm && <span className={'dot ' + comm.status} title={comm.status === 'online' ? 'You are online' : comm.status} />}
              </a>
            </nav>
          </header>
          {route.view === 'ask' ? (
            <Ask
              metas={metas}
              scope={route.scope}
              setScope={(id) => nav(id ? '/ask/' + encodeURIComponent(id) : '/ask')}
              chat={chat}
              setChat={setChat}
              onCite={(id, ch, b) => nav(`/read/${encodeURIComponent(id)}?ch=${ch}&b=${b}`)}
            />
          ) : route.view === 'community' ? (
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
              sources={sources}
              linking={linking}
              setLinking={setLinking}
              onLink={linkFolder}
              onSync={syncSource}
              onUnlink={unlinkSource}
              onFreeUp={freeUp}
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
