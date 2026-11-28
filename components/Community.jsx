'use client';
import { useMemo, useState } from 'react';
import { Cover, fmtSize } from './Library';
import { IDownload, IUsers } from './Icons';
import { Seg } from './SheetTabs';

export default function Community({ comm, tick, metas, settings, setSettings, onJoin, onLeave, onDownload, onOpen }) {
  const [room, setRoom] = useState(() => localStorage.getItem('novelize.room') || '');
  const [kind, setKind] = useState(() => (localStorage.getItem('novelize.room') ? 'private' : 'public'));
  const [password, setPassword] = useState('');
  const [q, setQ] = useState('');
  const [dl, setDl] = useState({}); // id -> progress | 'err'
  const owned = useMemo(() => new Set(metas.map((m) => m.id)), [metas]);
  const sharedCount = metas.filter((m) => m.shared).length;
  const books = useMemo(() => (comm ? comm.listBooks() : []), [comm, tick]); // eslint-disable-line
  const filtered = q.trim() ? books.filter((b) => (b.title + ' ' + (b.author || '')).toLowerCase().includes(q.toLowerCase())) : books;

  if (!comm) {
    return (
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Community library</h3>
        <p className="muted" style={{ fontSize: 14, lineHeight: 1.5 }}>
          Swap books directly with other readers, browser-to-browser over WebRTC. There is no server and no upload: you choose which books to share, and people in the same room
          download them straight from your device while you have the app open.
        </p>
        <div className="field">
          <div className="lbl">
            <span>Your display name</span>
          </div>
          <input className="inp" maxLength={32} placeholder="Anonymous reader" value={settings.nick} onChange={(e) => setSettings({ nick: e.target.value })} />
        </div>
        <div className="field">
          <div className="lbl">
            <span>Room</span>
          </div>
          <Seg
            value={kind}
            onChange={setKind}
            options={[
              ['public', 'Public library'],
              ['private', 'Private room'],
            ]}
          />
        </div>
        {kind === 'private' && (
          <>
            <div className="field">
              <input className="inp" placeholder="Room name (share it with friends)" value={room} onChange={(e) => setRoom(e.target.value)} />
            </div>
            <div className="field">
              <input className="inp" type="password" placeholder="Password (optional, encrypts the room)" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
          </>
        )}
        <button
          className="btn primary block"
          disabled={kind === 'private' && !room.trim()}
          onClick={() => {
            if (kind === 'private') localStorage.setItem('novelize.room', room.trim());
            else localStorage.removeItem('novelize.room');
            onJoin({ room: kind === 'private' ? room.trim() : 'public', password: kind === 'private' ? password : '' });
          }}
        >
          <IUsers /> Go online
        </button>
        <p className="note">
          You’re sharing {sharedCount} book{sharedCount === 1 ? '' : 's'}. Toggle sharing with the share icon in your library. Only share books you have the right to share.
        </p>
      </div>
    );
  }

  const peers = comm.peerCount();
  return (
    <>
      <div className="card">
        <div className="row">
          <span className={'status-dot ' + comm.status} />
          <b style={{ flex: 1 }}>
            {comm.status === 'online' ? 'Online' : comm.status === 'connecting' ? 'Connecting…' : 'Offline'} · {comm.o.room === 'public' ? 'Public library' : `Room “${comm.o.room}”`}
          </b>
          <button className="btn sm" onClick={onLeave}>
            Leave
          </button>
        </div>
        <p className="note">
          {peers} other reader{peers === 1 ? '' : 's'} here · you share {sharedCount} book{sharedCount === 1 ? '' : 's'}
          {comm.uploads ? ` · served ${comm.uploads} chunks` : ''}
          {comm.error ? ` · ${comm.error}` : ''}
        </p>
      </div>

      <h2>
        <span>Available now · {books.length}</span>
      </h2>
      {books.length > 4 && <input className="inp" placeholder="Search shared books" value={q} onChange={(e) => setQ(e.target.value)} style={{ marginBottom: 10 }} />}
      {!books.length && (
        <div className="empty">
          {comm.status === 'online'
            ? 'Nobody else is sharing books right now. Leave this tab open and they will show up as readers join.'
            : 'Looking for peers…'}
        </div>
      )}
      <div className="books">
        {filtered.map((b) => {
          const have = owned.has(b.id);
          const st = dl[b.id];
          return (
            <div key={b.id} className="book" style={{ cursor: 'default' }}>
              <Cover src={b.thumb} title={b.title} />
              <div className="info">
                <div className="title">{b.title}</div>
                {b.author && <div className="author">{b.author}</div>}
                <div className="sub">
                  <span className="chip">{(b.type || '').toUpperCase()}</span>
                  <span>{b.chapters} ch</span>
                  <span>{fmtSize(b.size)}</span>
                  <span className="chip ok">
                    {b.sources.length} peer{b.sources.length === 1 ? '' : 's'}
                  </span>
                </div>
                <div className="muted" style={{ fontSize: 12, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  from {b.sources.map((s) => s.name).join(', ')}
                </div>
                {typeof st === 'number' && (
                  <div className="bar">
                    <i style={{ width: `${st * 100}%` }} />
                  </div>
                )}
              </div>
              <div className="actions" style={{ justifyContent: 'center' }}>
                {have ? (
                  <button className="btn sm" onClick={() => onOpen(b.id)}>
                    Read
                  </button>
                ) : (
                  <button
                    className="btn sm primary"
                    disabled={typeof st === 'number'}
                    onClick={async () => {
                      setDl((d) => ({ ...d, [b.id]: 0 }));
                      const ok = await onDownload(b.id, (p) => setDl((d) => ({ ...d, [b.id]: p })));
                      setDl((d) => {
                        const n = { ...d };
                        delete n[b.id];
                        return n;
                      });
                      return ok;
                    }}
                  >
                    <IDownload /> {typeof st === 'number' ? Math.round(st * 100) + '%' : 'Get'}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
      <p className="note mt">
        Books travel peer-to-peer over encrypted WebRTC; public Nostr relays are only used so browsers can find each other. Every download is checked against the book’s content hash.
      </p>
    </>
  );
}
