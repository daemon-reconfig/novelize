'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import { ask, loadAI, saveAI, PROVIDERS } from '@/lib/ai';
import { Seg, Switch } from './Panels';
import { ISend, ISpark } from './Icons';

const esc = (s) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

/** Tiny, safe formatter: paragraphs, bullet lists, **bold**, and citation chips. */
function Answer({ text, metas, onCite }) {
  const byId = new Map(metas.map((m) => [m.id, m]));
  const inline = (line, key) => {
    const parts = line.split(/(\[\[cite:[^\]]+\]\]|\*\*[^*]+\*\*)/g);
    return parts.map((p, i) => {
      const c = p.match(/^\[\[cite:([^:\]]+):(\d+):(-?\d+)\]\]$/);
      if (c) {
        const m = byId.get(c[1]);
        const label = `${m ? (m.title.length > 22 ? m.title.slice(0, 20) + '…' : m.title) : 'Book'}, ch. ${c[2]}`;
        return (
          <button key={key + '-' + i} className="cite" onClick={() => onCite(c[1], +c[2] - 1, +c[3])} title="Open this passage">
            {label}
          </button>
        );
      }
      const b = p.match(/^\*\*([^*]+)\*\*$/);
      if (b) return <b key={key + '-' + i}>{b[1]}</b>;
      return <Fragment key={key + '-' + i}>{p}</Fragment>;
    });
  };
  const blocks = text.split(/\n{2,}/);
  return (
    <div className="answer">
      {blocks.map((blk, i) => {
        const lines = blk.split('\n').filter(Boolean);
        if (lines.length && lines.every((l) => /^\s*([-*•]|\d+\.)\s+/.test(l)))
          return (
            <ul key={i}>
              {lines.map((l, k) => (
                <li key={k}>{inline(l.replace(/^\s*([-*•]|\d+\.)\s+/, ''), `${i}-${k}`)}</li>
              ))}
            </ul>
          );
        return (
          <p key={i}>
            {lines.map((l, k) => (
              <Fragment key={k}>
                {k > 0 && <br />}
                {inline(l, `${i}-${k}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

function Setup({ cfg, setCfg, onDone }) {
  const [draft, setDraft] = useState(cfg);
  const p = PROVIDERS[draft.provider];
  return (
    <section className="join">
      <h1>Ask your library anything.</h1>
      <p>
        Connect your own AI and it can search, read and quote the books on your shelf: who a character is, what happened in chapter 300, where a term first appeared.
        Your key stays in this browser and requests go straight to the provider you pick.
      </p>
      <Seg
        label="Provider"
        value={draft.provider}
        onChange={(provider) => setDraft({ ...draft, provider, model: provider === 'anthropic' ? 'claude-sonnet-5-5' : draft.model && !draft.model.startsWith('claude-') ? draft.model : 'openai/gpt-4o-mini' })}
        options={[
          ['anthropic', 'Claude'],
          ['openai', 'OpenAI-compatible'],
        ]}
      />
      {draft.provider === 'openai' && (
        <label className="field">
          <span>Endpoint</span>
          <input className="inp" value={draft.baseUrl} onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })} placeholder="https://openrouter.ai/api/v1" />
        </label>
      )}
      <label className="field">
        <span>
          API key{' '}
          {p.keyUrl && (
            <a href={p.keyUrl} target="_blank" rel="noreferrer">
              (get one)
            </a>
          )}
        </span>
        <input className="inp" type="password" autoComplete="off" value={draft.apiKey} onChange={(e) => setDraft({ ...draft, apiKey: e.target.value.trim() })} placeholder={draft.provider === 'openai' ? 'Leave empty for local servers like Ollama' : p.keyHint} />
      </label>
      <label className="field">
        <span>Model</span>
        {draft.provider === 'anthropic' ? (
          <select className="sel" value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })}>
            {p.models.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        ) : (
          <input className="inp" value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} placeholder="e.g. openai/gpt-4o-mini or llama3.1" />
        )}
      </label>
      <button
        className="btn lamp"
        disabled={(draft.provider === 'anthropic' && !draft.apiKey) || !draft.model}
        onClick={() => {
          saveAI(draft);
          setCfg(draft);
          onDone();
        }}
      >
        Save and start asking
      </button>
      <p className="hint">
        Works with Claude, OpenAI, OpenRouter, Groq, Together, or a local Ollama (run it with OLLAMA_ORIGINS set to this site). The model needs tool calling. Usage is billed by
        your provider.
      </p>
    </section>
  );
}

export default function Ask({ metas, scope, setScope, chat, setChat, onCite }) {
  const [cfg, setCfg] = useState(loadAI);
  const [editing, setEditing] = useState(!cfg.apiKey && cfg.provider === 'anthropic');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [chat]);
  const available = metas.filter((m) => m.fetched !== false);

  if (editing) return <Setup cfg={cfg} setCfg={setCfg} onDone={() => setEditing(false)} />;

  const send = async (text) => {
    const question = (text ?? q).trim();
    if (!question || busy) return;
    setQ('');
    setBusy(true);
    const history = chat.filter((m) => m.role !== 'error' && m.text).map((m) => ({ role: m.role, text: m.text }));
    const id = Math.random();
    setChat((c) => [...c, { role: 'user', text: question }, { _id: id, role: 'assistant', text: '', steps: [], pending: true }]);
    const update = (fn) => setChat((c) => c.map((m) => (m._id === id ? { ...m, ...fn(m) } : m)));
    try {
      const answer = await ask(cfg, { metas, scope, spoilerFree: cfg.spoilerFree }, history, question, (step) => update((m) => ({ steps: [...m.steps, step.summary] })));
      update(() => ({ text: answer || 'I couldn’t come up with an answer.', pending: false }));
    } catch (e) {
      update(() => ({ role: 'error', text: e?.message || String(e), pending: false }));
    } finally {
      setBusy(false);
    }
  };

  const scopeBook = metas.find((m) => m.id === scope);
  const suggestions = scopeBook
    ? [`Summarise what has happened so far in ${scopeBook.title}`, 'Who are the main characters and how are they connected?', 'Remind me what happened in the last chapter I read']
    : ['Which of my books should I read next, and why?', 'Find every book where a sword is named', 'Summarise the book I’m currently reading'];

  return (
    <section className="ask">
      <div className="ask-bar">
        <select className="sel" value={scope || ''} onChange={(e) => setScope(e.target.value || null)} aria-label="Which books to ask about">
          <option value="">All books ({available.length})</option>
          {available.map((m) => (
            <option key={m.id} value={m.id}>
              {m.title}
            </option>
          ))}
        </select>
        <button className="btn sm quiet" onClick={() => setEditing(true)}>
          {cfg.provider === 'anthropic' ? 'Claude' : 'Custom AI'}: {cfg.model.split('/').pop()}
        </button>
      </div>
      <div className="group ask-spoil">
        <Switch
          label="Spoiler-free"
          hint="The AI can only read up to the chapter you’re on in each book."
          checked={cfg.spoilerFree}
          onChange={(spoilerFree) => {
            const n = { ...cfg, spoilerFree };
            saveAI(n);
            setCfg(n);
          }}
        />
      </div>

      <div className="thread" aria-live="polite">
        {!chat.length && (
          <div className="ask-empty">
            <ISpark />
            <p>{available.length ? 'Ask about characters, plot, places, or anything you half-remember.' : 'Open a book first. The AI can only read books that are on this device.'}</p>
            {available.length > 0 &&
              suggestions.map((s) => (
                <button key={s} className="suggest" onClick={() => send(s)}>
                  {s}
                </button>
              ))}
          </div>
        )}
        {chat.map((m, i) =>
          m.role === 'user' ? (
            <div key={i} className="msg you">
              {m.text}
            </div>
          ) : (
            <div key={i} className={'msg ai' + (m.role === 'error' ? ' err' : '')}>
              {m.steps?.length > 0 && (
                <ul className="steps">
                  {m.steps.map((s, k) => (
                    <li key={k}>{s}</li>
                  ))}
                </ul>
              )}
              {m.pending && (
                <p className="status-line">
                  <i className="spin" /> Thinking…
                </p>
              )}
              {m.role === 'error' ? <p>{m.text}</p> : m.text && <Answer text={m.text} metas={metas} onCite={onCite} />}
            </div>
          )
        )}
        <div ref={endRef} />
      </div>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <textarea
          className="inp"
          rows={1}
          value={q}
          placeholder={scopeBook ? `Ask about ${scopeBook.title}` : 'Ask about your books'}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
        />
        <button className="btn lamp" disabled={busy || !q.trim()} aria-label="Send">
          <ISend />
        </button>
        {chat.length > 0 && (
          <button type="button" className="btn quiet sm clear" onClick={() => setChat([])} disabled={busy}>
            New chat
          </button>
        )}
      </form>
    </section>
  );
}
