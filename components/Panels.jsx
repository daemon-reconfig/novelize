'use client';
import { useEffect, useState } from 'react';
import { FONTS, THEMES } from '@/lib/settings';
import { LANGS } from '@/lib/translate';

export function Seg({ value, options, onChange, label }) {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={String(v)} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, hint, checked, onChange }) {
  return (
    <label className="switch-row">
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <input type="checkbox" className="switch" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

function Slider({ label, value, shown, min, max, step, onChange }) {
  return (
    <label className="slider">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <output>{shown ?? value}</output>
    </label>
  );
}

/* ------------------------------- Display ------------------------------- */
export function DisplayPanel({ s, set }) {
  const custom = s.theme === 'custom' ? s.custom : THEMES[s.theme] || s.custom;
  return (
    <div className="panel">
      <div className="samples" role="radiogroup" aria-label="Theme">
        {Object.entries(THEMES).map(([k, t]) => (
          <button key={k} role="radio" aria-checked={s.theme === k} className={'sample' + (s.theme === k ? ' on' : '')} onClick={() => set({ theme: k })}>
            <span className="page" style={{ background: t.bg, color: t.fg }}>
              <i style={{ background: t.term }} />
              <i />
              <i />
            </span>
            {t.name}
          </button>
        ))}
        <button role="radio" aria-checked={s.theme === 'custom'} className={'sample' + (s.theme === 'custom' ? ' on' : '')} onClick={() => set({ theme: 'custom' })}>
          <span className="page" style={{ background: s.custom.bg, color: s.custom.fg }}>
            <i style={{ background: s.custom.term }} />
            <i />
            <i />
          </span>
          Yours
        </button>
      </div>
      {s.theme === 'custom' && (
        <div className="pickers">
          {[
            ['bg', 'Page'],
            ['fg', 'Text'],
            ['term', 'Glossary words'],
          ].map(([k, label]) => (
            <label key={k}>
              <input type="color" value={custom[k]} onChange={(e) => set({ theme: 'custom', custom: { ...custom, [k]: e.target.value } })} />
              {label}
            </label>
          ))}
        </div>
      )}

      <div className="fonts" role="radiogroup" aria-label="Font">
        {Object.entries(FONTS).map(([k, f]) => (
          <button key={k} role="radio" aria-checked={s.font === k} className={s.font === k ? 'on' : ''} onClick={() => set({ font: k })}>
            <b style={{ fontFamily: f.css }}>Ag</b>
            <span>{f.label}</span>
          </button>
        ))}
      </div>

      <div className="sizer">
        <button onClick={() => set({ fs: Math.max(12, s.fs - 1) })} aria-label="Smaller text">
          <span style={{ fontSize: 14 }}>A</span>
        </button>
        <output>{s.fs}</output>
        <button onClick={() => set({ fs: Math.min(40, s.fs + 1) })} aria-label="Larger text">
          <span style={{ fontSize: 22 }}>A</span>
        </button>
      </div>

      <Seg
        label="Layout"
        value={s.mode}
        onChange={(mode) => set({ mode })}
        options={[
          ['scroll', 'Endless scroll'],
          ['chapter', 'One chapter'],
          ['paged', 'Pages'],
        ]}
      />

      <div className="group">
        <Slider label="Line height" value={s.lh} shown={s.lh.toFixed(2)} min={1.1} max={2.6} step={0.05} onChange={(lh) => set({ lh })} />
        <Slider label="Paragraph gap" value={s.ps} shown={s.ps.toFixed(1)} min={0} max={2.5} step={0.1} onChange={(ps) => set({ ps })} />
        <Slider label="Margins" value={s.mx} min={0} max={80} step={2} onChange={(mx) => set({ mx })} />
        <Slider label="Column width" value={s.mw} min={420} max={1400} step={20} onChange={(mw) => set({ mw })} />
        <Slider label="Weight" value={s.weight} min={300} max={700} step={100} onChange={(weight) => set({ weight })} />
        <Slider label="Brightness" value={s.bright} shown={s.bright + '%'} min={25} max={100} step={1} onChange={(bright) => set({ bright })} />
      </div>
      <div className="group">
        <Switch label="Justify text" checked={s.align === 'justify'} onChange={(v) => set({ align: v ? 'justify' : 'left' })} />
        <Switch label="Indent paragraphs" checked={s.indent} onChange={(indent) => set({ indent })} />
        <Switch label="Emphasise glossary words" checked={s.hl} onChange={(hl) => set({ hl })} />
      </div>
    </div>
  );
}

/* ------------------------------ Translate ------------------------------ */
export function TranslatePanel({ s, set, onPre, onClear, busy }) {
  return (
    <div className="panel">
      <div className="group">
        <Switch label="Translate this book" hint="Each chapter is translated when you reach it, then kept on this device." checked={s.trOn} onChange={(trOn) => set({ trOn })} />
      </div>
      <label className="field">
        <span>Into</span>
        <select className="sel" value={s.trLang} onChange={(e) => set({ trLang: e.target.value })}>
          {LANGS.map(([k, l]) => (
            <option key={k} value={k}>
              {l}
            </option>
          ))}
        </select>
      </label>
      <Seg
        label="Show"
        value={s.trShow}
        onChange={(trShow) => set({ trShow })}
        options={[
          ['tr', 'Translation'],
          ['both', 'Side by side'],
        ]}
      />
      <Seg
        label="Service"
        value={s.trEngine}
        onChange={(trEngine) => set({ trEngine })}
        options={[
          ['google', 'Google'],
          ['mymemory', 'MyMemory'],
        ]}
      />
      <div className="group">
        <Switch label="Prepare the next chapter early" checked={s.trAhead} onChange={(trAhead) => set({ trAhead })} />
      </div>
      <div className="row2">
        <button className="btn" onClick={onPre} disabled={busy}>
          Translate next 10 chapters
        </button>
        <button className="btn quiet" onClick={onClear}>
          Forget translations
        </button>
      </div>
      <p className="note">Names coming out wrong? Select one in the text and choose “Add to glossary” to fix it across the whole book. Only the chapter text is sent to the translation service.</p>
    </div>
  );
}

/* -------------------------------- Listen -------------------------------- */
export function ListenPanel({ s, set, speaking, onToggle }) {
  const [voices, setVoices] = useState([]);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const load = () => setVoices(speechSynthesis.getVoices());
    load();
    speechSynthesis.addEventListener?.('voiceschanged', load);
    return () => speechSynthesis.removeEventListener?.('voiceschanged', load);
  }, []);
  return (
    <div className="panel">
      <button className="btn lamp wide" onClick={onToggle}>
        {speaking ? 'Stop reading aloud' : 'Read aloud from here'}
      </button>
      <div className="group">
        <Slider label="Speed" value={s.ttsRate} shown={s.ttsRate.toFixed(1) + '×'} min={0.5} max={3} step={0.1} onChange={(ttsRate) => set({ ttsRate })} />
      </div>
      {voices.length > 0 && (
        <label className="field">
          <span>Voice</span>
          <select className="sel" value={s.ttsVoice} onChange={(e) => set({ ttsVoice: e.target.value })}>
            <option value="">Device default</option>
            {voices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </select>
        </label>
      )}
      <p className="note">Uses your device’s built-in voices. The paragraph being read is highlighted and the page follows along.</p>
    </div>
  );
}

/* --------------------------------- More --------------------------------- */
export function MorePanel({ s, set, shared, onShare, onLibrary }) {
  const canFs = typeof document !== 'undefined' && !!document.documentElement.requestFullscreen;
  return (
    <div className="panel">
      <div className="group">
        <Switch label="Share this book" hint="Readers in your community room can download it from you." checked={shared} onChange={onShare} />
        <Switch label="Tap top or bottom to scroll" hint="In endless scroll and one-chapter layouts" checked={s.tapZones} onChange={(tapZones) => set({ tapZones })} />
        <Switch label="Progress line at the bottom" checked={s.progressBar} onChange={(progressBar) => set({ progressBar })} />
        <Switch label="Keep the screen on" checked={s.wake} onChange={(wake) => set({ wake })} />
      </div>
      <div className="row2">
        {canFs && (
          <button className="btn" onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}>
            Full screen
          </button>
        )}
        <button className="btn" onClick={onLibrary}>
          Back to shelf
        </button>
      </div>
      <p className="note">On a keyboard: arrow keys change chapter (or page), M shows the controls, T opens contents.</p>
    </div>
  );
}
