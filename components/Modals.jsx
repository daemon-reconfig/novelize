'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { IPlus, ISearch, ITrash, IX } from './Icons';

function Modal({ title, sub, onClose, children, actions }) {
  return (
    <div className="modal-wrap ui-layer" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-label={title}>
        <header>
          <h3>
            {title}
            {sub && <small>{sub}</small>}
          </h3>
          {actions}
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IX />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

export function TocModal({ book, current, lengths = [], titleOf, onPick, onClose }) {
  const [q, setQ] = useState('');
  const curRef = useRef(null);
  const items = useMemo(() => {
    const all = book.chapters.map((c, i) => ({ i, title: titleOf(i) }));
    if (!q.trim()) return all;
    const s = q.toLowerCase();
    return all.filter((x) => x.title.toLowerCase().includes(s) || String(x.i + 1) === s);
  }, [q, book]); // eslint-disable-line
  useEffect(() => {
    curRef.current?.scrollIntoView({ block: 'center' });
  }, []);
  return (
    <Modal title="Contents" sub={`${book.chapters.length} chapters`} onClose={onClose}>
      <div className="search">
        <ISearch />
        <input placeholder="Find a chapter by name or number" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="body">
        {items.map((x) => (
          <button key={x.i} ref={x.i === current ? curRef : null} className={'toc-item' + (x.i === current ? ' on' : x.i < current ? ' done' : '')} onClick={() => onPick(x.i)}>
            <span className="n">{x.i + 1}</span>
            <span className="t">{x.title}</span>
            {lengths[x.i] ? <span className="m">{Math.max(1, Math.round(lengths[x.i] / 230))} min</span> : null}
          </button>
        ))}
        {!items.length && <div className="empty">No chapters match.</div>}
      </div>
    </Modal>
  );
}

export function TermsModal({ terms, add, onSave, onClose }) {
  const [rows, setRows] = useState(() => {
    const r = terms.map((t) => ({ ...t }));
    if (add && !r.some((t) => t.from === add)) r.unshift({ from: add, to: add, on: true });
    if (!r.length) r.push({ from: '', to: '', on: true });
    return r;
  });
  const fileRef = useRef(null);
  const upd = (i, patch) => setRows((rs) => rs.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  const exportJSON = () => {
    const blob = new Blob([JSON.stringify(rows.filter((r) => r.from), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'terms.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const importJSON = async (f) => {
    try {
      const data = JSON.parse(await f.text());
      const list = (Array.isArray(data) ? data : Object.entries(data).map(([from, to]) => ({ from, to }))).filter((t) => t.from);
      setRows((rs) => {
        const map = new Map(rs.filter((r) => r.from).map((r) => [r.from, r]));
        for (const t of list) map.set(t.from, { from: t.from, to: t.to ?? t.from, on: t.on !== false });
        return [...map.values()];
      });
    } catch {
      alert('Could not read that file. Expected JSON like [{"from":"A","to":"B"}] or {"A":"B"}.');
    }
  };
  return (
    <Modal title="Glossary" sub="Applies to this book" onClose={onClose}>
      <div className="body">
        <p className="note" style={{ marginTop: 0, marginBottom: 14 }}>
          Every word on the left is replaced by the word on the right, everywhere in the book. Useful for fixing names that machine translation gets wrong. Leave the right side empty to only emphasise the word.
        </p>
        {rows.map((r, i) => (
          <div className="term-row" key={i}>
            <input className="inp" placeholder="In the text" value={r.from} onChange={(e) => upd(i, { from: e.target.value })} autoFocus={i === 0 && !!add} />
            <span className="muted" style={{ textAlign: 'center' }}>
              →
            </span>
            <input className="inp" placeholder="Show as" value={r.to} onChange={(e) => upd(i, { to: e.target.value })} />
            <input type="checkbox" className="switch" checked={r.on !== false} onChange={(e) => upd(i, { on: e.target.checked })} aria-label="Enabled" />
            <button className="icon-btn" onClick={() => setRows((rs) => rs.filter((_, k) => k !== i))} aria-label="Remove">
              <ITrash />
            </button>
          </div>
        ))}
        <div className="row mt" style={{ flexWrap: 'wrap' }}>
          <button className="btn sm" onClick={() => setRows((rs) => [...rs, { from: '', to: '', on: true }])}>
            <IPlus /> New word
          </button>
          <button className="btn sm" onClick={() => fileRef.current.click()}>
            Import
          </button>
          <button className="btn sm" onClick={exportJSON}>
            Export
          </button>
          <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={(e) => e.target.files[0] && importJSON(e.target.files[0])} />
          <div style={{ flex: 1 }} />
          <button className="btn lamp" onClick={() => onSave(rows.filter((r) => r.from.trim()).map((r) => ({ from: r.from.trim(), to: r.to.trim(), on: r.on !== false })))}>
            Save glossary
          </button>
        </div>
      </div>
    </Modal>
  );
}
