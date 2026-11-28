'use client';
import { useEffect, useState } from 'react';
import { FONTS, THEMES } from '@/lib/settings';
import { LANGS } from '@/lib/translate';
import { IChevL, IChevR, IEdit, IHome, IList, IMax, IPlay, ISpeaker, IStop } from './Icons';

export function Seg({ value, options, onChange }) {
  return (
    <div className="seg">
      {options.map(([v, label]) => (
        <button key={String(v)} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="toggle">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" className="switch" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Range({ label, value, display, min, max, step, onChange }) {
  return (
    <div className="field">
      <div className="lbl">
        <span>{label}</span>
        <span>{display ?? value}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
    </div>
  );
}

/* --------------------------------- Read --------------------------------- */
export function ReadTab({ pos, n, meta, coverURL, speaking, onPrev, onNext, onJump, onToc, onTerms, onLibrary, onTts }) {
  const [slide, setSlide] = useState(null);
  const shown = slide ?? pos.ch + 1;
  const commit = () => {
    if (slide != null && slide - 1 !== pos.ch) onJump(slide - 1);
    setSlide(null);
  };
  return (
    <>
      <div className="navrow">
        <button className="btn" onClick={onPrev} disabled={pos.ch <= 0}>
          <IChevL /> Prev
        </button>
        <div className="chinfo">
          <b>
            Ch. {shown} / {n}
          </b>
          <span>{(pos.pct || 0).toFixed(2)}%</span>
        </div>
        <button className="btn" onClick={onNext} disabled={pos.ch >= n - 1}>
          Next <IChevR />
        </button>
      </div>
      {n > 1 && (
        <div className="slider-row">
          <input
            type="range"
            min={1}
            max={n}
            value={shown}
            onChange={(e) => setSlide(+e.target.value)}
            onPointerUp={commit}
            onKeyUp={commit}
            onTouchEnd={commit}
            aria-label="Jump to chapter"
          />
        </div>
      )}
      <div className="grid2">
        <button className="btn" onClick={onToc}>
          <IList /> Contents
        </button>
        <button className="btn bookcard" onClick={onLibrary}>
          {coverURL ? <img src={coverURL} alt="" /> : <div className="ph cover">{(meta?.title || '?')[0]}</div>}
          <div className="meta">
            <small>{meta?.type || 'Book'}</small>
            <span>{meta?.title}</span>
          </div>
          <IChevR />
        </button>
        <button className="btn" onClick={onTerms}>
          <IEdit /> Edit Terms
        </button>
        <button className="btn" onClick={onTts}>
          {speaking ? <IStop /> : <ISpeaker />} {speaking ? 'Stop reading' : 'Read aloud'}
        </button>
      </div>
    </>
  );
}

/* -------------------------------- Display -------------------------------- */
export function DisplayTab({ s, set }) {
  return (
    <>
      <div className="field">
        <div className="lbl">
          <span>Theme</span>
        </div>
        <div className="swatches">
          {Object.entries(THEMES).map(([k, t]) => (
            <button key={k} className={'swatch' + (s.theme === k ? ' on' : '')} style={{ background: t.bg, color: t.fg }} onClick={() => set({ theme: k })} title={t.name}>
              Aa
            </button>
          ))}
          <button className={'swatch' + (s.theme === 'custom' ? ' on' : '')} style={{ background: s.custom.bg, color: s.custom.fg }} onClick={() => set({ theme: 'custom' })} title="Custom">
            ✎
          </button>
        </div>
      </div>
      <div className="field">
        <div className="lbl">
          <span>Custom colours</span>
        </div>
        <div className="colors">
          {[
            ['bg', 'Page'],
            ['fg', 'Text'],
            ['term', 'Terms'],
          ].map(([k, label]) => (
            <label key={k}>
              <input
                type="color"
                value={(s.theme === 'custom' ? s.custom : THEMES[s.theme] || s.custom)[k]}
                onChange={(e) => {
                  const base = s.theme === 'custom' ? s.custom : THEMES[s.theme] || s.custom;
                  set({ theme: 'custom', custom: { bg: base.bg, fg: base.fg, term: base.term, [k]: e.target.value } });
                }}
              />
              {label}
            </label>
          ))}
        </div>
      </div>
      <div className="field">
        <div className="lbl">
          <span>Layout</span>
        </div>
        <Seg
          value={s.mode}
          onChange={(mode) => set({ mode })}
          options={[
            ['scroll', 'Infinite scroll'],
            ['chapter', 'By chapter'],
            ['paged', 'Pages'],
          ]}
        />
      </div>
      <div className="field">
        <div className="lbl">
          <span>Font</span>
        </div>
        <select className="sel" value={s.font} onChange={(e) => set({ font: e.target.value })}>
          {Object.entries(FONTS).map(([k, f]) => (
            <option key={k} value={k}>
              {f.label}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <div className="lbl">
          <span>Text size</span>
          <span>{s.fs}px</span>
        </div>
        <div className="stepper">
          <button className="btn" onClick={() => set({ fs: Math.max(12, s.fs - 1) })} aria-label="Smaller">
            A−
          </button>
          <input type="range" min={12} max={40} value={s.fs} onChange={(e) => set({ fs: +e.target.value })} />
          <button className="btn" onClick={() => set({ fs: Math.min(40, s.fs + 1) })} aria-label="Bigger">
            A+
          </button>
        </div>
      </div>
      <Range label="Line height" value={s.lh} display={s.lh.toFixed(2)} min={1.1} max={2.6} step={0.05} onChange={(lh) => set({ lh })} />
      <Range label="Paragraph spacing" value={s.ps} display={s.ps.toFixed(1) + 'em'} min={0} max={2.5} step={0.1} onChange={(ps) => set({ ps })} />
      <Range label="Side margins" value={s.mx} display={s.mx + 'px'} min={0} max={80} step={2} onChange={(mx) => set({ mx })} />
      <Range label="Max text width (desktop)" value={s.mw} display={s.mw + 'px'} min={420} max={1400} step={20} onChange={(mw) => set({ mw })} />
      <Range label="Font weight" value={s.weight} min={300} max={700} step={100} onChange={(weight) => set({ weight })} />
      <Range label="Brightness" value={s.bright} display={s.bright + '%'} min={25} max={100} step={1} onChange={(bright) => set({ bright })} />
      <div className="field">
        <div className="lbl">
          <span>Alignment</span>
        </div>
        <Seg
          value={s.align}
          onChange={(align) => set({ align })}
          options={[
            ['left', 'Left'],
            ['justify', 'Justify'],
          ]}
        />
      </div>
      <Toggle label="Indent paragraphs" checked={s.indent} onChange={(indent) => set({ indent })} />
      <Toggle label="Highlight terms" hint="Bold names / glossary terms like a web novel" checked={s.hl} onChange={(hl) => set({ hl })} />
    </>
  );
}

/* ------------------------------- Translate ------------------------------- */
export function TranslateTab({ s, set, onPre, onClear, busy }) {
  return (
    <>
      <Toggle label="Translate this book" hint="Chapters are translated as you reach them and cached on this device" checked={s.trOn} onChange={(trOn) => set({ trOn })} />
      <div className="field mt">
        <div className="lbl">
          <span>Translate to</span>
        </div>
        <select className="sel" value={s.trLang} onChange={(e) => set({ trLang: e.target.value })}>
          {LANGS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <div className="lbl">
          <span>Show</span>
        </div>
        <Seg
          value={s.trShow}
          onChange={(trShow) => set({ trShow })}
          options={[
            ['tr', 'Translation only'],
            ['both', 'Original + translation'],
          ]}
        />
      </div>
      <div className="field">
        <div className="lbl">
          <span>Engine</span>
        </div>
        <Seg
          value={s.trEngine}
          onChange={(trEngine) => set({ trEngine })}
          options={[
            ['google', 'Google (free)'],
            ['mymemory', 'MyMemory'],
          ]}
        />
      </div>
      <Toggle label="Translate next chapter ahead" checked={s.trAhead} onChange={(trAhead) => set({ trAhead })} />
      <div className="grid2 mt">
        <button className="btn" onClick={onPre} disabled={busy}>
          Next 10 chapters
        </button>
        <button className="btn danger" onClick={onClear}>
          Clear cache
        </button>
      </div>
      <p className="note">Tip: machine translation mangles names. Select a name in the text and tap “Add as term” to fix it everywhere. Translation sends chapter text to the chosen service; nothing else leaves your device.</p>
    </>
  );
}

/* ---------------------------------- More ---------------------------------- */
export function MoreTab({ s, set, speaking, onTts, shared, onShare }) {
  const [voices, setVoices] = useState([]);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => setVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.addEventListener?.('voiceschanged', load);
    return () => speechSynthesis.removeEventListener?.('voiceschanged', load);
  }, []);
  const canFs = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;
  return (
    <>
      <h4 className="sec">Read aloud</h4>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className="btn primary" onClick={onTts} style={{ minWidth: 130 }}>
          {speaking ? <IStop /> : <IPlay />} {speaking ? 'Stop' : 'Play'}
        </button>
        <div style={{ flex: 1 }}>
          <Range label="Speed" value={s.ttsRate} display={s.ttsRate.toFixed(1) + '×'} min={0.5} max={3} step={0.1} onChange={(ttsRate) => set({ ttsRate })} />
        </div>
      </div>
      {voices.length > 0 && (
        <div className="field">
          <select className="sel" value={s.ttsVoice} onChange={(e) => set({ ttsVoice: e.target.value })}>
            <option value="">Default voice</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </div>
      )}
      <h4 className="sec mt">Reading</h4>
      <Toggle label="Tap zones in scroll mode" hint="Tap top / bottom quarter to scroll a screen" checked={s.tapZones} onChange={(tapZones) => set({ tapZones })} />
      <Toggle label="Progress line" checked={s.progressBar} onChange={(progressBar) => set({ progressBar })} />
      <Toggle label="Keep screen on" hint="While the reader is open" checked={s.wake} onChange={(wake) => set({ wake })} />
      <Toggle label="Share this book with the community" hint="Peers in your community room can download it from you" checked={shared} onChange={onShare} />
      {canFs && (
        <button
          className="btn block mt"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
        >
          <IMax /> Toggle fullscreen
        </button>
      )}
      <p className="note">Keyboard: ← → chapters (pages in page mode) · M menu · T contents · Esc close.</p>
    </>
  );
}
