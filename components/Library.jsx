'use client';
import { useEffect, useRef, useState } from 'react';
import * as store from '@/lib/store';
import Ribbon from './Ribbon';
import { IDots, IPlus, IShare, ITrash, ILink, ICloud, IRefresh, IX } from './Icons';
import { sourceLabel } from '@/lib/remote';

export function fmtSize(b) {
  if (!b && b !== 0) return '';
  if (b < 1024) return b + ' B';
  if (b < 1024 ** 2) return (b / 1024).toFixed(0) + ' KB';
  if (b < 1024 ** 3) return (b / 1024 ** 2).toFixed(1) + ' MB';
  return (b / 1024 ** 3).toFixed(2) + ' GB';
}

function hue(s) {
  let h = 0;
  for (const c of s || '?') h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}

/** Real cover if we have one, otherwise a typeset cover generated from the title. */
export function Cover({ src, title, author, className = '' }) {
  if (src) return <img className={'cover ' + className} src={src} alt="" />;
  const h = hue(title);
  return (
    <div className={'cover gen ' + className} style={{ '--h': h }} aria-hidden="true">
      <b>{title}</b>
      {author && <span>{author}</span>}
    </div>
  );
}

export function AddButton({ onFiles, className = 'btn', children = 'Add a book' }) {
  const input = useRef(null);
  return (
    <>
      <button className={className} onClick={() => input.current.click()}>
        <IPlus /> {children}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept=".pdf,.epub,.txt,.md,.html,.htm,application/pdf,application/epub+zip,text/plain"
        onChange={(e) => {
          if (e.target.files.length) onFiles([...e.target.files]);
          e.target.value = '';
        }}
      />
    </>
  );
}

function BookMenu({ m, onToggleShare, onDelete, onFreeUp, onClose }) {
  const [sure, setSure] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    const off = (e) => !ref.current?.contains(e.target) && onClose();
    setTimeout(() => addEventListener('pointerdown', off), 0);
    return () => removeEventListener('pointerdown', off);
  }, [onClose]);
  return (
    <div className="menu" ref={ref} role="menu">
      {m.fetched !== false && (
        <button role="menuitem" onClick={() => (onToggleShare(m.id), onClose())}>
          <IShare /> {m.shared ? 'Stop sharing' : 'Share with the community'}
        </button>
      )}
      {m.remote && m.fetched && (
        <button role="menuitem" onClick={() => (onFreeUp(m.id), onClose())}>
          <ICloud /> Free up space (keep in {sourceLabel(m.remote.kind)})
        </button>
      )}
      <button role="menuitem" className="danger" onClick={() => (sure ? (onDelete(m.id), onClose()) : setSure(true))}>
        <ITrash /> {sure ? 'Tap again to remove' : 'Remove from shelf'}
      </button>
    </div>
  );
}

function LinkSheet({ linking, setLinking, onLink, onClose }) {
  const [url, setUrl] = useState('');
  const busy = linking && !linking.error;
  return (
    <div className="modal-wrap ui-layer" onClick={(e) => e.target === e.currentTarget && !busy && onClose()}>
      <div className="modal" role="dialog" aria-label="Link a folder">
        <header>
          <h3>Link a folder</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close" disabled={busy}>
            <IX />
          </button>
        </header>
        <div className="body link-body">
          <p className="note">
            Paste a Google Drive or MEGA link to a folder of books. They show up on your shelf right away. Each book is only fetched, from {''}
            the folder straight to this device, the first time you open it.
          </p>
          <form
            className="link-form"
            onSubmit={async (e) => {
              e.preventDefault();
              if (await onLink(url)) onClose();
            }}
          >
            <input className="inp" autoFocus inputMode="url" placeholder="https://drive.google.com/drive/folders/…" value={url} onChange={(e) => (setUrl(e.target.value), linking?.error && setLinking(null))} disabled={busy} />
            <button className="btn lamp" disabled={!url.trim() || busy}>
              {busy ? 'Reading…' : 'Link folder'}
            </button>
          </form>
          {busy && (
            <p className="status-line">
              <i className="spin" /> {linking.msg}
            </p>
          )}
          {linking?.error && <p className="error-line">{linking.error}</p>}
          <ul className="howto">
            <li>
              <b>Google Drive:</b> the folder must be shared as “Anyone with the link”. Subfolders are included.
            </li>
            <li>
              <b>MEGA:</b> use the full folder link, including the key after the #. Files are decrypted on this device.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}

export default function Library({ metas, loading, onFiles, onOpen, onDelete, onToggleShare, communityOn, onCommunity, sources = [], linking, setLinking, onLink, onSync, onUnlink, onFreeUp }) {
  const [linkOpen, setLinkOpen] = useState(false);
  const [menu, setMenu] = useState(null);
  const [usage, setUsage] = useState(null);
  useEffect(() => {
    store.estimate().then(setUsage);
  }, [metas]);

  const recent = metas.find((m) => m.lastRead > 0);

  if (!metas.length && !loading) {
    return (
      <section className="welcome">
        <h1>Your shelf is empty.</h1>
        <p>Add a PDF or EPUB and it becomes clean, scrollable text you can restyle, translate and listen to. Files never leave this device unless you choose to share them.</p>
        <div className="row">
          <AddButton onFiles={onFiles} className="btn lamp" />
          <button className="btn" onClick={() => setLinkOpen(true)}>
            <ILink /> Link Drive or MEGA folder
          </button>
          <button className="btn quiet" onClick={onCommunity}>
            Browse the community
          </button>
        </div>
        {linkOpen && <LinkSheet linking={linking} setLinking={setLinking} onLink={onLink} onClose={() => (setLinkOpen(false), setLinking(null))} />}
        <p className="hint">You can also drop files anywhere on this page.</p>
      </section>
    );
  }

  return (
    <>
      {recent && (
        <section className="resume">
          <button className="resume-cover" onClick={() => onOpen(recent.id)} aria-label={`Resume ${recent.title}`}>
            <Cover src={recent.cover} title={recent.title} author={recent.author} />
          </button>
          <div className="resume-body">
            <p className="kicker">Continue reading</p>
            <h2>{recent.title}</h2>
            {recent.author && <p className="by">{recent.author}</p>}
            {recent.lengths?.length > 1 && <Ribbon lengths={recent.lengths} ch={recent.progress?.ch || 0} interactive={false} max={56} label="Reading progress" />}
            <p className="where">
              Chapter {(recent.progress?.ch || 0) + 1} of {recent.chapterCount}, {Math.floor(recent.progress?.pct || 0)}% through
            </p>
            <button className="btn lamp" onClick={() => onOpen(recent.id)}>
              Resume
            </button>
          </div>
        </section>
      )}

      <div className="shelf-head">
        <h2>
          Shelf <span>{metas.length}</span>
        </h2>
        <div className="row">
          <button className="btn" onClick={() => setLinkOpen(true)} aria-label="Link a Drive or MEGA folder">
            <ILink /> <span className="hide-sm">Link folder</span>
          </button>
          <AddButton onFiles={onFiles} />
        </div>
      </div>

      {sources.length > 0 && (
        <div className="sources">
          {sources.map((s) => (
            <div key={s.id} className="source">
              <ICloud />
              <div className="src-name">
                <b>{s.name}</b>
                <span>
                  {sourceLabel(s.kind)}, {s.count} book{s.count === 1 ? '' : 's'}
                </span>
              </div>
              <button className="round sm" onClick={() => onSync(s)} aria-label={`Check ${s.name} for new books`} title="Check for new books">
                <IRefresh />
              </button>
              <button className="round sm" onClick={() => onUnlink(s)} aria-label={`Unlink ${s.name}`} title="Unlink">
                <IX />
              </button>
            </div>
          ))}
          {linking && !linking.error && !linkOpen && (
            <p className="status-line">
              <i className="spin" /> {linking.msg}
            </p>
          )}
        </div>
      )}
      {linkOpen && <LinkSheet linking={linking} setLinking={setLinking} onLink={onLink} onClose={() => (setLinkOpen(false), setLinking(null))} />}

      <div className="shelf">
        {loading && (
          <div className="tile loading" aria-live="polite">
            <div className="cover gen" style={{ '--h': 220 }}>
              <b>{Math.round(loading.p * 100)}%</b>
              <span>{loading.msg}</span>
            </div>
            <div className="tile-title">{loading.name}</div>
          </div>
        )}
        {metas.map((m) => {
          const pct = m.progress?.pct || 0;
          return (
            <div key={m.id} className="tile">
              <button className="tile-open" onClick={() => onOpen(m.id)} aria-label={`Open ${m.title}`}>
                <Cover src={m.cover} title={m.title} author={m.author} />
                {pct > 0 && (
                  <span className="tile-bar">
                    <i style={{ width: `${pct}%` }} />
                  </span>
                )}
                {m.shared && <span className="tile-shared" title="Shared with the community" />}
                {m.remote && !m.fetched && (
                  <span className="tile-cloud" title={`In ${sourceLabel(m.remote.kind)}. Fetched when you open it.`}>
                    <ICloud />
                  </span>
                )}
              </button>
              <div className="tile-row">
                <div className="tile-title">{m.title}</div>
                <button className="tile-more" onClick={() => setMenu(menu === m.id ? null : m.id)} aria-label={`Options for ${m.title}`} aria-haspopup="menu">
                  <IDots />
                </button>
                {menu === m.id && <BookMenu m={m} onToggleShare={onToggleShare} onDelete={onDelete} onFreeUp={onFreeUp} onClose={() => setMenu(null)} />}
              </div>
              <div className="tile-sub">
                {pct > 0 ? `${Math.floor(pct)}% read` : m.remote && !m.fetched ? `${m.type?.toUpperCase()} in ${sourceLabel(m.remote.kind)}` : `${m.chapterCount} chapters, ${m.type?.toUpperCase()}`}
              </div>
            </div>
          );
        })}
      </div>

      <footer className="shelf-foot">
        {usage?.usage ? <span>{fmtSize(usage.usage)} stored on this device.</span> : null}
        {metas.some((m) => m.shared) && !communityOn && (
          <span>
            {' '}
            Shared books are only available while you’re online in the{' '}
            <button className="link" onClick={onCommunity}>
              community
            </button>
            .
          </span>
        )}
      </footer>
    </>
  );
}
