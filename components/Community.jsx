'use client';
import { useMemo, useState } from 'react';
import { Cover, fmtSize } from './Library';
import { IDownload } from './Icons';
import { Seg } from './Panels';

export default function Community({ comm, tick, metas, settings, setSettings, onJoin, onLeave, onDownload, onOpen }) {
  const [room, setRoom] = useState(() => localStorage.getItem('novelize.room') || '');
  const [kind, setKind] = useState(() => (localStorage.getItem('novelize.room') ? 'private' : 'public'));
  const [password, setPassword] = useState('');
  const [q, setQ] = useState('');
  const [dl, setDl] = useState({});
  const owned = useMemo(() => new Map(metas.flatMap((m) => [[m.id, m.id], [m.hash, m.id]]).filter(([k]) => k)), [metas]);
  const sharedCount = metas.filter((m) => m.shared).length;
  const books = useMemo(() => (comm ? comm.listBooks() : []), [comm, tick]); // eslint-disable-line
  const filtered = q.trim() ? books.filter((b) => (b.title + ' ' + (b.author || '')).toLowerCase().includes(q.toLowerCase())) : books;

  if (!comm) {
    return (
      <section className="join">
        <h1>Borrow books from other readers.</h1>
        <p>
          People here lend books straight from their own browser to yours. No server keeps a copy. You choose which of your books to lend, and they can only be
          borrowed while you have Novelize open.
        </p>
        <label className="field">
          <span>Name other readers see</span>
          <input className="inp" maxLength={32} placeholder="Anonymous reader" value={settings.nick} onChange={(e) => setSettings({ nick: e.target.value })} />
        </label>
        <Seg
          label="Room"
          value={kind}
          onChange={setKind}
          options={[
            ['public', 'Everyone'],
            ['private', 'Private room'],
          ]}
        />
        {kind === 'private' && (
          <div className="pair">
            <label className="field">
              <span>Room name</span>
              <input className="inp" placeholder="Share this with friends" value={room} onChange={(e) => setRoom(e.target.value)} />
            </label>
            <label className="field">
              <span>Password, optional</span>
              <input className="inp" type="password" placeholder="Encrypts the room" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          </div>
        )}
        <button
          className="btn lamp"
          disabled={kind === 'private' && !room.trim()}
          onClick={() => {
            if (kind === 'private') localStorage.setItem('novelize.room', room.trim());
            else localStorage.removeItem('novelize.room');
            onJoin({ room: kind === 'private' ? room.trim() : 'public', password: kind === 'private' ? password : '' });
          }}
        >
          Join {kind === 'private' ? 'room' : 'the community'}
        </button>
        <p className="hint">
          {sharedCount ? `You’re lending ${sharedCount} book${sharedCount === 1 ? '' : 's'}.` : 'You aren’t lending any books yet.'} Turn lending on or off from a book’s menu on your
          shelf. Only lend books you have the right to share.
        </p>
      </section>
    );
  }

  const peers = comm.peerCount();
  const where = comm.o.room === 'public' ? 'the community' : `room “${comm.o.room}”`;
  return (
    <>
      <div className="presence">
        <span className={'dot ' + comm.status} />
        <p>
          {comm.status === 'connecting' && `Looking for readers in ${where}…`}
          {comm.status === 'online' && `${peers ? `${peers} other reader${peers === 1 ? '' : 's'}` : 'No one else'} in ${where} right now.`}
          {comm.status === 'error' && `Couldn’t join ${where}. ${comm.error}`}
          {comm.status === 'online' && comm.error && ` ${comm.error}`}
          {comm.uploads ? ` You’ve lent ${comm.uploads} pieces of books so far.` : ''}
        </p>
        <button className="btn sm" onClick={onLeave}>
          Leave
        </button>
      </div>

      <div className="shelf-head">
        <h2>
          Available now <span>{books.length}</span>
        </h2>
        {books.length > 6 && <input className="inp search-inline" placeholder="Search titles" value={q} onChange={(e) => setQ(e.target.value)} />}
      </div>

      {!books.length && (
        <p className="quiet-empty">
          {comm.status === 'online' ? 'Nobody is lending books at the moment. Keep this page open; titles appear as readers join.' : 'Connecting to other readers…'}
        </p>
      )}

      <div className="shelf">
        {filtered.map((b) => {
          const have = owned.has(b.id);
          const st = dl[b.id];
          const busy = typeof st === 'number';
          return (
            <div key={b.id} className="tile">
              <div className="tile-open as-div">
                <Cover src={b.thumb} title={b.title} author={b.author} />
                {busy && (
                  <span className="tile-bar">
                    <i style={{ width: `${st * 100}%` }} />
                  </span>
                )}
              </div>
              <div className="tile-title">{b.title}</div>
              <div className="tile-sub">
                {fmtSize(b.size)}, lent by {b.sources.length > 1 ? `${b.sources.length} readers` : b.sources[0].name}
              </div>
              {have ? (
                <button className="btn sm" onClick={() => onOpen(owned.get(b.id))}>
                  Open
                </button>
              ) : (
                <button
                  className="btn sm lamp"
                  disabled={busy}
                  onClick={async () => {
                    setDl((d) => ({ ...d, [b.id]: 0 }));
                    await onDownload(b.id, (p) => setDl((d) => ({ ...d, [b.id]: p })));
                    setDl((d) => {
                      const n = { ...d };
                      delete n[b.id];
                      return n;
                    });
                  }}
                >
                  <IDownload /> {busy ? `Borrowing ${Math.round(st * 100)}%` : 'Borrow'}
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p className="hint">
        Books travel directly between browsers over an encrypted WebRTC connection. Public Nostr relays only help readers find each other. Each book is checked against its
        fingerprint before it lands on your shelf.
      </p>
    </>
  );
}
