import type { TutorMessage, TutorMode } from '@pooplessons/lessons';
import { useState, type SubmitEvent } from 'react';
import { api, said } from '../client/api';

const QUICK: { mode: TutorMode; says: string }[] = [
  { mode: 'hint', says: 'Give me a hint' },
  { mode: 'explain', says: 'Explain it another way' },
  { mode: 'example', says: 'Show me an example' },
];

/** Questions about the part of the lesson on the screen. The server grounds the answer in that part's text. */
export function TutorPanel({ segmentId }: { segmentId: string }) {
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(content: string, mode: TutorMode) {
    const next: TutorMessage[] = [...messages, { role: 'user', content }];
    setMessages(next);
    setText('');
    setBusy(true);
    setError(null);
    try {
      const { reply } = await api.post<{ reply: string }>('/api/tutor', { segmentId, mode, messages: next.slice(-20) });
      setMessages([...next, { role: 'assistant', content: reply }]);
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    if (text.trim()) void ask(text.trim(), 'chat');
  }

  return (
    <section className="stack" aria-label="Tutor">
      {messages.length > 0 && (
        <div className="chat" aria-live="polite">
          {messages.map((message, index) => (
            <p key={index} className={message.role}>
              {message.content}
            </p>
          ))}
        </div>
      )}
      {busy && (
        <p className="note">
          <i className="waiting" /> The tutor is thinking
        </p>
      )}
      {error && (
        <p className="said" data-tone="bad" role="alert">
          {error}
        </p>
      )}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {QUICK.map((quick) => (
          <button key={quick.mode} type="button" className="button quiet" disabled={busy} onClick={() => ask(quick.says, quick.mode)}>
            {quick.says}
          </button>
        ))}
      </div>
      <form onSubmit={submit} style={{ display: 'flex', gap: '0.5rem' }}>
        <label className="field" style={{ flex: 1 }}>
          <input value={text} onChange={(event) => setText(event.target.value)} maxLength={4000} placeholder="Ask about this part" aria-label="Ask the tutor about this part" />
        </label>
        <button className="button" type="submit" disabled={busy || !text.trim()}>
          Ask
        </button>
      </form>
    </section>
  );
}
