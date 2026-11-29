'use client';
import { useMemo, useRef, useState } from 'react';

/** Bucket per-chapter lengths into at most `max` bars, normalised 0..1. */
export function ribbonBars(lengths, max = 72) {
  const n = lengths.length;
  if (!n) return [];
  const B = Math.min(n, max);
  const bars = [];
  for (let i = 0; i < B; i++) {
    const a = Math.floor((i * n) / B), z = Math.max(a + 1, Math.floor(((i + 1) * n) / B));
    let sum = 0;
    for (let k = a; k < z; k++) sum += lengths[k] || 0;
    bars.push({ a, z, v: sum / (z - a) });
  }
  const sorted = bars.map((b) => b.v).sort((x, y) => x - y);
  const cap = sorted[Math.floor(sorted.length * 0.95)] || 1; // ignore extreme outliers
  return bars.map((b) => ({ ...b, v: Math.max(0.12, Math.min(1, b.v / cap)) }));
}

/**
 * The book ribbon: the whole book drawn as chapter-length bars.
 * Read chapters are lit; drag anywhere to scrub to a chapter.
 */
export default function Ribbon({ lengths, ch, frac = 0, onCommit, titleOf, interactive = true, max = 72, label = 'Book position' }) {
  const ref = useRef(null);
  const [scrub, setScrub] = useState(null); // {ch, x}
  const n = lengths.length;
  const bars = useMemo(() => ribbonBars(lengths, max), [lengths, max]);
  const at = scrub ? scrub.ch : ch;
  const pos = n ? ((scrub ? scrub.ch + 0.5 : ch + frac) / n) * 100 : 0;

  const pick = (e) => {
    const r = ref.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(r.width, e.clientX - r.left));
    const c = Math.min(n - 1, Math.floor((x / r.width) * n));
    setScrub({ ch: c, x });
    return c;
  };
  const handlers = interactive
    ? {
        onPointerDown: (e) => {
          ref.current.setPointerCapture?.(e.pointerId);
          pick(e);
        },
        onPointerMove: (e) => scrub && pick(e),
        onPointerUp: (e) => {
          const c = pick(e);
          setScrub(null);
          onCommit?.(c);
        },
        onPointerCancel: () => setScrub(null),
        onKeyDown: (e) => {
          if (e.key === 'ArrowRight') onCommit?.(Math.min(n - 1, ch + 1));
          if (e.key === 'ArrowLeft') onCommit?.(Math.max(0, ch - 1));
        },
      }
    : {};

  return (
    <div
      className={'ribbon' + (interactive ? ' live' : '') + (scrub ? ' scrubbing' : '')}
      ref={ref}
      role={interactive ? 'slider' : 'img'}
      aria-label={label}
      aria-valuemin={1}
      aria-valuemax={n}
      aria-valuenow={at + 1}
      tabIndex={interactive ? 0 : -1}
      {...handlers}
    >
      <div className="bars">
        {bars.map((b, i) => {
          const state = b.z <= at ? 'read' : b.a <= at && at < b.z ? 'here' : '';
          return <i key={i} className={state} style={{ height: `${b.v * 100}%` }} />;
        })}
      </div>
      <span className="needle" style={{ left: `${pos}%` }} />
      {scrub && (
        <div className="bubble" style={{ left: Math.max(70, Math.min((ref.current?.clientWidth || 0) - 70, scrub.x)) }}>
          <b>Chapter {scrub.ch + 1}</b>
          <span>{titleOf?.(scrub.ch)}</span>
        </div>
      )}
    </div>
  );
}
