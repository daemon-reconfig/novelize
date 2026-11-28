// Peer-to-peer community library.
//
// Signalling goes through public Nostr relays (via Trystero) only to let browsers find each other;
// the books themselves travel directly browser-to-browser over encrypted WebRTC data channels.
// Every user publishes a small catalog of the books they chose to share. Downloads are fetched in
// chunks, from several peers when more than one has the same book, and verified against the
// book's content hash (the book id) before they are saved.

import { hashFile } from './parsers';

export const APP_ID = 'novelize-community-library-v1';
const CHUNK = 256 * 1024;

/* ------------------------- local (BroadcastChannel) room ------------------------- */
// Same API subset as a Trystero room; lets two tabs on one device talk without the internet.
// Used for testing (?p2p=local).
function makeLocalRoom(roomId) {
  const self = Math.random().toString(36).slice(2, 10);
  const bc = new BroadcastChannel('novelize-local-' + roomId);
  const states = new Map(); // ns -> {mine, others: Map, handlers:Set}
  const reqHandlers = new Map();
  const pending = new Map();
  const joinH = new Set(), leaveH = new Set();
  const peers = new Set();
  const post = (m) => bc.postMessage({ ...m, from: self });
  bc.onmessage = ({ data: m }) => {
    if (m.to && m.to !== self) return;
    if (m.type === 'hello' || m.type === 'hello-back') {
      if (!peers.has(m.from)) {
        peers.add(m.from);
        joinH.forEach((h) => h({ peerId: m.from, userId: m.from }));
      }
      if (m.type === 'hello') post({ type: 'hello-back', to: m.from });
      for (const [ns, st] of states) post({ type: 'state', ns, value: st.mine, to: m.from });
    } else if (m.type === 'bye') {
      peers.delete(m.from);
      for (const st of states.values()) {
        st.others.delete(m.from);
        st.handlers.forEach((h) => h(undefined, { userId: m.from, peerId: m.from, removed: true, self: false }));
      }
      leaveH.forEach((h) => h({ peerId: m.from, userId: m.from }));
    } else if (m.type === 'state') {
      const st = states.get(m.ns);
      if (!st) return;
      st.others.set(m.from, m.value);
      st.handlers.forEach((h) => h(m.value, { userId: m.from, peerId: m.from, removed: false, self: false }));
    } else if (m.type === 'req') {
      const h = reqHandlers.get(m.ns);
      Promise.resolve()
        .then(() => {
          if (!h) throw new Error('no handler');
          return h(m.data, { peerId: m.from, userId: m.from });
        })
        .then((value) => post({ type: 'res', id: m.id, to: m.from, value }))
        .catch((e) => post({ type: 'res', id: m.id, to: m.from, error: String(e?.message || e) }));
    } else if (m.type === 'res') {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      m.error ? p.reject(new Error(m.error)) : p.resolve(m.value);
    }
  };
  setTimeout(() => post({ type: 'hello' }), 50);
  addEventListener('pagehide', () => post({ type: 'bye' }));
  return {
    ready: Promise.resolve(),
    getSelf: async () => ({ userId: self, peerId: self }),
    makeUserState(ns, init) {
      const st = { mine: init, others: new Map(), handlers: new Set() };
      states.set(ns, st);
      return {
        set: async (v) => {
          st.mine = typeof v === 'function' ? v(st.mine) : v;
          post({ type: 'state', ns, value: st.mine });
        },
        getAll: () => Object.fromEntries([[self, st.mine], ...st.others]),
        onChange: (h) => (st.handlers.add(h), () => st.handlers.delete(h)),
      };
    },
    makeAction(ns) {
      return {
        onRequest: (h) => (reqHandlers.set(ns, h), () => reqHandlers.delete(ns)),
        request: (data, { target, timeoutMs = 20000 }) =>
          new Promise((resolve, reject) => {
            const id = Math.random().toString(36).slice(2);
            pending.set(id, { resolve, reject });
            post({ type: 'req', id, ns, data, to: target });
            setTimeout(() => pending.has(id) && (pending.delete(id), reject(new Error('timeout'))), timeoutMs);
          }),
      };
    },
    onPeerJoin: (h) => (joinH.add(h), () => joinH.delete(h)),
    onPeerLeave: (h) => (leaveH.add(h), () => leaveH.delete(h)),
    onError: () => () => {},
    getPeers: () => Object.fromEntries([...peers].map((p) => [p, { userId: p }])),
    leave: async () => {
      post({ type: 'bye' });
      bc.close();
    },
  };
}

/* ------------------------------------ community ------------------------------------ */

export class Community {
  /**
   * @param {object} o
   * @param {string} o.room        room name ("public" = the big shared library)
   * @param {string} o.password    optional; makes a private, encrypted room
   * @param {string} o.name        display name
   * @param {(id:string)=>Promise<Blob|null>} o.getSharedFile  returns the original file if shared
   */
  constructor(o) {
    this.o = o;
    this.status = 'connecting';
    this.error = '';
    this.users = {}; // userId -> {name, books, peerId}
    this.listeners = new Set();
    this.selfId = null;
    this.uploads = 0;
  }
  on(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit() {
    this.listeners.forEach((f) => f(this));
  }

  async start() {
    const roomId = 'library:' + (this.o.room || 'public').trim().toLowerCase();
    const local = typeof location !== 'undefined' && new URLSearchParams(location.search).get('p2p') === 'local';
    try {
      if (local) this.room = makeLocalRoom(roomId);
      else {
        const { joinRoom } = await import('trystero');
        this.room = joinRoom(
          { appId: APP_ID, password: this.o.password || undefined, maxReceiveBytes: 4 * 1024 * 1024 },
          roomId
        );
      }
    } catch (e) {
      this.status = 'error';
      this.error = String(e?.message || e);
      this.emit();
      return;
    }
    const room = this.room;
    room.onError?.((e) => {
      if (e.code === 'relay-failed') {
        this.error = 'Could not reach the signalling relays. Check your connection.';
        this.emit();
      }
    });
    this.catalog = room.makeUserState('catalog', { name: '', books: [] }, { maxBytes: 600 * 1024 });
    this.catalog.onChange(
      (value, ctx) => {
        if (ctx.self) return;
        if (ctx.removed || !value) delete this.users[ctx.userId];
        else this.users[ctx.userId] = { ...value, peerId: ctx.peerId };
        this.emit();
      },
      { replay: true }
    );
    room.onPeerJoin(() => this.emit());
    room.onPeerLeave(({ userId }) => {
      // user state removal arrives separately; keep the UI in sync quickly anyway
      const stillThere = Object.values(room.getPeers?.() || {}).some((p) => p.userId === userId);
      if (!stillThere) delete this.users[userId];
      this.emit();
    });

    this.infoAction = room.makeAction('book-info', { kind: 'request' });
    this.chunkAction = room.makeAction('book-chunk', { kind: 'request' });
    this.infoAction.onRequest(async ({ id }) => {
      const f = await this.o.getSharedFile(id);
      if (!f) throw new Error('not shared');
      return { id, size: f.size, name: f.name || id, type: f.type || '', chunk: CHUNK };
    });
    this.chunkAction.onRequest(async ({ id, i }) => {
      const f = await this.o.getSharedFile(id);
      if (!f) throw new Error('not shared');
      this.uploads++;
      this.emit();
      return await f.slice(i * CHUNK, (i + 1) * CHUNK).arrayBuffer();
    });

    try {
      await room.ready;
      this.selfId = (await room.getSelf?.())?.userId || null;
      this.status = 'online';
      this.error = '';
    } catch (e) {
      this.status = 'error';
      this.error = String(e?.message || e);
    }
    if (this.pendingCatalog) await this.publish(...this.pendingCatalog);
    this.emit();
  }

  async publish(name, books) {
    if (!this.catalog) {
      this.pendingCatalog = [name, books];
      return;
    }
    let payload = { name, books };
    if (JSON.stringify(payload).length > 550 * 1024) payload = { name, books: books.map(({ thumb, ...b }) => b) };
    await this.catalog.set(payload);
  }

  peerCount() {
    return Object.keys(this.users).length;
  }

  /** Books available from others, de-duplicated by id. */
  listBooks() {
    const map = new Map();
    for (const [uid, u] of Object.entries(this.users)) {
      for (const b of u.books || []) {
        if (!b || !b.id) continue;
        const e = map.get(b.id) || { ...b, sources: [] };
        e.sources.push({ userId: uid, peerId: u.peerId, name: u.name || 'Anonymous' });
        if (!e.thumb && b.thumb) e.thumb = b.thumb;
        map.set(b.id, e);
      }
    }
    return [...map.values()].sort((a, b) => b.sources.length - a.sources.length || a.title.localeCompare(b.title));
  }

  async download(id, onProgress = () => {}, signal) {
    const entry = this.listBooks().find((b) => b.id === id);
    if (!entry) throw new Error('Nobody online is sharing this book right now.');
    const sources = entry.sources.map((s) => s.peerId || s.userId);
    let info = null, lastErr;
    for (const target of sources) {
      try {
        info = await this.infoAction.request({ id }, { target, timeoutMs: 15000 });
        break;
      } catch (e) {
        lastErr = e;
      }
    }
    if (!info) throw new Error('Could not reach any peer sharing this book. ' + (lastErr?.message || ''));
    const n = Math.ceil(info.size / info.chunk);
    const parts = new Array(n);
    let done = 0, next = 0;
    const worker = async (w) => {
      while (next < n) {
        if (signal?.aborted) throw new Error('Cancelled');
        const i = next++;
        let ok = false;
        for (let attempt = 0; attempt < sources.length * 3 && !ok; attempt++) {
          const target = sources[(w + attempt) % sources.length];
          try {
            const buf = await this.chunkAction.request({ id, i }, { target, timeoutMs: 30000 });
            parts[i] = buf instanceof ArrayBuffer ? buf : buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf;
            ok = true;
          } catch (e) {
            lastErr = e;
          }
        }
        if (!ok) throw new Error('Transfer failed: ' + (lastErr?.message || 'peer went offline'));
        done++;
        onProgress(done / n);
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, n) }, (_, w) => worker(w)));
    const file = new File(parts, info.name, { type: info.type });
    const hash = await hashFile(file);
    if (hash !== id) throw new Error('Downloaded file failed the integrity check and was discarded.');
    return file;
  }

  async leave() {
    try {
      await this.room?.leave();
    } catch {}
    this.status = 'offline';
    this.listeners.clear();
  }
}
