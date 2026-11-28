'use client';
import { useEffect, useRef, useState } from 'react';
import * as store from '@/lib/store';
import { IBook, IShare, ITrash, IUpload, IUsers } from './Icons';

export function fmtSize(b) {
  if (!b && b !== 0) return '';
  if (b < 1024) return b + ' B';
  if (b < 1024 ** 2) return (b / 1024).toFixed(0) + ' KB';
  if (b < 1024 ** 3) return (b / 1024 ** 2).toFixed(1) + ' MB';
  return (b / 1024 ** 3).toFixed(2) + ' GB';
}

export function Cover({ src, title }) {
  if (src) return <img className="cover" src={src} alt="" />;
  const hue = [...(title || '?')].reduce((a, c) => a + c.charCodeAt(0), 0) % 360;
  return (
    <div className="cover" style={{ background: `linear-gradient(135deg, hsl(${hue} 45% 38%), hsl(${(hue + 50) % 360} 45% 22%))` }}>
      {(title || '?').trim()[0]?.toUpperCase()}
    </div>
  );
}

export default function Library({ metas, loading, onFiles, onOpen, onDelete, onToggleShare, communityOn }) {
  const [over, setOver] = useState(false);
  const [confirm, setConfirm] = useState(null);
  const [usage, setUsage] = useState(null);
  const input = useRef(null);
  useEffect(() => {
    store.estimate().then(setUsage);
  }, [metas]);
  useEffect(() => {
    if (!confirm) return;
    const t = setTimeout(() => setConfirm(null), 3000);
    return () => clearTimeout(t);
  }, [confirm]);

  return (
    <>
      <label
        className={'drop' + (over ? ' over' : '')}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          if (e.dataTransfer.files.length) onFiles([...e.dataTransfer.files]);
        }}
      >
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
        <IUpload />
        <strong>Open a PDF or EPUB</strong>
        <span>Also TXT &amp; HTML · tap to choose or drop files here · stays on your device</span>
      </label>

      {loading && (
        <div className="loadbar">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{loading.name}</b>
            <span className="muted">{Math.round(loading.p * 100)}%</span>
          </div>
          <div className="muted" style={{ fontSize: 12.5, marginTop: 4 }}>
            {loading.msg}
          </div>
          <div className="bar">
            <i style={{ width: `${loading.p * 100}%` }} />
          </div>
        </div>
      )}

      <h2>
        <span>Your library · {metas.length}</span>
        {usage?.usage ? <span style={{ textTransform: 'none', letterSpacing: 0, fontWeight: 500 }}>{fmtSize(usage.usage)} used</span> : null}
      </h2>
      {!metas.length && !loading && (
        <div className="empty">
          <IBook />
          <p>No books yet. Open a file above, or grab one from the Community tab.</p>
        </div>
      )}
      <div className="books">
        {metas.map((m) => {
          const pct = m.progress?.pct || 0;
          return (
            <div key={m.id} className="book" role="button" tabIndex={0} onClick={() => onOpen(m.id)} onKeyDown={(e) => e.key === 'Enter' && onOpen(m.id)}>
              <Cover src={m.cover} title={m.title} />
              <div className="info">
                <div className="title">{m.title}</div>
                {m.author && <div className="author">{m.author}</div>}
                <div className="sub">
                  <span className="chip">{(m.type || '').toUpperCase()}</span>
                  <span>{m.chapterCount} ch</span>
                  {pct > 0 && <span className="chip blue">{pct.toFixed(1)}%</span>}
                  {m.shared && <span className="chip ok">Shared</span>}
                  {m.from && <span className="chip">via P2P</span>}
                </div>
                <div className="bar" style={{ marginTop: 6, height: 4 }}>
                  <i style={{ width: `${pct}%` }} />
                </div>
              </div>
              <div className="actions" onClick={(e) => e.stopPropagation()}>
                <button
                  className={'icon-btn' + (m.shared ? ' on' : '')}
                  title={m.shared ? 'Shared with community — tap to stop' : 'Share with community'}
                  aria-label="Share with community"
                  onClick={() => onToggleShare(m.id)}
                >
                  <IShare />
                </button>
                <button
                  className="icon-btn"
                  style={confirm === m.id ? { color: '#ff5d5d', background: 'rgba(255,80,80,.12)' } : null}
                  title={confirm === m.id ? 'Tap again to delete' : 'Delete'}
                  aria-label="Delete"
                  onClick={() => (confirm === m.id ? (setConfirm(null), onDelete(m.id)) : setConfirm(m.id))}
                >
                  <ITrash />
                </button>
              </div>
            </div>
          );
        })}
      </div>
      {metas.some((m) => m.shared) && !communityOn && (
        <p className="note mt">You have shared books, but you are not connected to the community. Open the Community tab to go online.</p>
      )}
    </>
  );
}
