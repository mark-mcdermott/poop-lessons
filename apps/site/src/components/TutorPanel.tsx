import type { TutorMessage, TutorMode } from '@pooplessons/lessons';
import { useState, type SubmitEvent } from 'react';
import { api, said } from '../client/api';
import { IN_APP } from '../client/server';

/** For an account that is not on Pro: how many questions a day it has, whether it is a guest, and whether Pro can be bought from here. */
export interface FreeTutor {
  perDay: number;
  guest: boolean;
  canBuy: boolean;
}

const QUICK: { mode: TutorMode; says: string }[] = [
  { mode: 'hint', says: 'Give me a hint' },
  { mode: 'explain', says: 'Explain it another way' },
  { mode: 'example', says: 'Show me an example' },
];

/**
 * Questions about the part of the lesson on the screen. The server grounds the answer in that part's text. Pro asks
 * as much as it likes. Anybody else has a few questions a day (`free`), is told how many, and is told plainly when
 * they are gone: the server does the counting, and this only repeats what it said.
 */
export function TutorPanel({ segmentId, free = null }: { segmentId: string; free?: FreeTutor | null }) {
  const [messages, setMessages] = useState<TutorMessage[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** How many of today's questions are left, once the server has said. Until it has, only the day's number is known. */
  const [left, setLeft] = useState<number | null>(null);
  const [spent, setSpent] = useState(false);

  async function ask(content: string, mode: TutorMode) {
    const next: TutorMessage[] = [...messages, { role: 'user', content }];
    setMessages(next);
    setText('');
    setBusy(true);
    setError(null);
    try {
      const { reply, left: now } = await api.post<{ reply: string; left: number | null }>('/api/tutor', { segmentId, mode, messages: next.slice(-20) });
      setMessages([...next, { role: 'assistant', content: reply }]);
      setLeft(now);
      if (now === 0) setSpent(true);
    } catch (thrown) {
      // A question that was refused was never asked: it is taken back off the page, so the talk shows only what was answered.
      setMessages(messages);
      if ((thrown as { code?: string } | null)?.code === 'tutor_spent') setSpent(true);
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
      {free && !error && (
        <p className="note tutor-free" role="status">
          {spent
            ? free.guest
              ? 'That was today\u2019s free question.'
              : 'Those were today\u2019s free questions. There are more tomorrow.'
            : left === null
              ? free.perDay === 1
                ? 'You have 1 free question for the tutor a day.'
                : `You have ${free.perDay} free questions for the tutor a day.`
              : `${left} free ${left === 1 ? 'question' : 'questions'} left today.`}{' '}
          {free.guest && !IN_APP ? (
            <a href="/login/?keep=1">Keep my progress for more</a>
          ) : free.canBuy && !IN_APP ? (
            <a href="/pricing/">Pro has no limit</a>
          ) : null}
        </p>
      )}
      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
        {QUICK.map((quick) => (
          <button key={quick.mode} type="button" className="button quiet" disabled={busy || spent} onClick={() => ask(quick.says, quick.mode)}>
            {quick.says}
          </button>
        ))}
      </div>
      <form onSubmit={submit} style={{ display: 'flex', gap: '0.5rem' }}>
        <label className="field" style={{ flex: 1 }}>
          <input value={text} onChange={(event) => setText(event.target.value)} maxLength={4000} placeholder="Ask about this part" aria-label="Ask the tutor about this part" />
        </label>
        <button className="button" type="submit" disabled={busy || spent || !text.trim()}>
          Ask
        </button>
      </form>
    </section>
  );
}
