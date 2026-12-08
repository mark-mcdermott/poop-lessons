import type { AnswerResult, QuestionView } from '@pooplessons/lessons';
import { useEffect, useRef, useState } from 'react';
import { said } from '../client/api';
import { confetti, rightAnswer } from '../client/cheer';
import { cheer, miss, twist } from '../client/cheers';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

/**
 * Whether this is a device with a real keyboard and a mouse. On a phone the
 * return key has to stay a new line, since there is no Shift to hold.
 */
const KEYBOARD = typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

export interface Given {
  selectedIndex?: number;
  answerText?: string;
  responseMs: number;
}

interface Props {
  question: Omit<QuestionView, 'answered'>;
  /** How it was marked, once it has been. */
  result: AnswerResult | null;
  /** False for a guess made before the answer was taught: it is not called right or wrong so bluntly. */
  scored: boolean;
  /** Sends the answer to be marked. The result comes back through `result`. */
  onAnswer: (given: Given) => Promise<void>;
  /** Asks for a second look at a written answer marked wrong. The new result comes back through `result`. */
  onAppeal: (appealId: string) => Promise<void>;
}

/** One question, asked and then marked in place. Lessons and review both ask with it. */
export function Question({ question, result, scored, onAnswer, onAppeal }: Props) {
  const [busy, setBusy] = useState(false);
  // The option pressed, held as pressed from the press until its mark is back, so the button never looks let go of in between.
  const [picked, setPicked] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const shownAt = useRef(Date.now());
  // Set when an answer is sent from here, so only a fresh mark is cheered and not one shown again on a later visit.
  const fresh = useRef(false);
  // What is said if the answer is right: picked once for this question, so it does not change while it is on the page.
  const [glad] = useState(cheer);
  // The same for an answer that was not right. Each is chosen once for this question, so it does not change while it is on the page.
  const [sorry] = useState(miss);
  const [turn] = useState(twist);
  const [flourish, setFlourish] = useState<number | null>(null);
  const [looking, setLooking] = useState(false);
  // The note on how an answer was marked can be put away. A new mark brings it back.
  const [shut, setShut] = useState(false);
  useEffect(() => setShut(false), [result]);

  useEffect(() => {
    if (!fresh.current || !result) return;
    fresh.current = false;
    if (!result.correct || !scored) return;
    const earned = rightAnswer();
    if (earned === 'confetti') confetti();
    else setFlourish(earned);
  }, [result]);

  async function answer(given: Omit<Given, 'responseMs'>) {
    setBusy(true);
    setPicked(given.selectedIndex ?? null);
    setError(null);
    fresh.current = true;
    try {
      await onAnswer({ ...given, responseMs: Date.now() - shownAt.current });
    } catch (thrown) {
      // It was not taken: the option is let go of, and can be pressed again.
      setPicked(null);
      setError(said(thrown));
    } finally {
      setBusy(false);
    }
  }

  async function appeal(appealId: string) {
    setLooking(true);
    setError(null);
    // A mark changed to right is cheered like any other right answer.
    fresh.current = true;
    try {
      await onAppeal(appealId);
    } catch (thrown) {
      fresh.current = false;
      setError(said(thrown));
    } finally {
      setLooking(false);
    }
  }

  const heading = !result
    ? ''
    : result.appeal === 'changed'
      ? 'You were right.'
      : result.appeal === 'kept'
        ? 'Looked again: not this time.'
        : result.correct
          ? // One of a hundred glad things, and never "good guess": that calls a right answer luck.
            glad
          : scored
            ? sorry
            : turn;

  const verdict = result && !shut && (
    <div
      // A second look brings a new verdict in: it is unrolled afresh.
      key={result.appeal ?? 'first'}
      className="verdict unroll"
      data-tone={result.correct ? 'good' : scored ? 'bad' : undefined}
      data-cheer={flourish ?? undefined}
      role="status"
    >
      <svg className="verdict-mark" viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="16" />
        {result.correct ? <path d="M9.5 16.5l4.5 4.5 8.5-9.5" /> : <path d="M11 11l10 10M21 11L11 21" />}
      </svg>
      <button type="button" className="verdict-shut" aria-label="Hide this note" onClick={() => setShut(true)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <strong className="verdict-title">{heading}</strong>
      <p>{result.feedback ?? result.explanation}</p>
      {result.feedback && result.expectedAnswer && (
        <p>
          <strong>A good answer:</strong> {result.expectedAnswer}
        </p>
      )}
      {result.xp > 0 && <p className="note">+{result.xp} XP</p>}
      {result.appealId && (
        <p className="second-look">
          <button type="button" disabled={looking} onClick={() => void appeal(result.appealId!)}>
            {looking ? (
              <>
                <i className="waiting" /> Taking a second look
              </>
            ) : (
              'I think I was right'
            )}
          </button>
        </p>
      )}
    </div>
  );

  if (question.kind === 'mcq') {
    return (
      <fieldset className="question stack">
        <legend>{question.prompt}</legend>
        <div className="options">
          {(question.options ?? []).map((option, index) => {
            const state = !result
              ? picked === null
                ? undefined
                : index === picked
                  ? 'picked'
                  : 'other'
              : index === result.correctIndex
                ? 'right'
                : index === result.selectedIndex
                  ? 'wrong'
                  : 'other';
            return (
              <button
                key={index}
                type="button"
                className="option"
                data-state={state}
                disabled={busy || result !== null}
                onClick={() => answer({ selectedIndex: index })}
              >
                <span className="letter">{LETTERS[index]}</span>
                <span>{option}</span>
                {state === 'picked' && (
                  <span className="mark">
                    <i className="waiting" /> Checking
                  </span>
                )}
                {state === 'right' && <span className="mark">Right answer</span>}
                {state === 'wrong' && <span className="mark">Your answer</span>}
              </button>
            );
          })}
        </div>
        {error && (
          <p className="said" data-tone="bad" role="alert">
            {error}
          </p>
        )}
        {verdict}
      </fieldset>
    );
  }

  return (
    <form
      className="question stack"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim()) void answer({ answerText: text.trim() });
      }}
    >
      <label className="field">
        <span className="prompt">{question.prompt}</span>
        {result ? (
          <p className="said">{result.answerText}</p>
        ) : (
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              // With a real keyboard, Enter sends and Shift+Enter starts a new line. Not while a word is still being composed.
              if (!KEYBOARD || event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
              event.preventDefault();
              if (text.trim() && !busy) void answer({ answerText: text.trim() });
            }}
            maxLength={2000}
            placeholder="A sentence or two is plenty."
          />
        )}
      </label>
      {!result && (
        <div className="send-row">
          <button className="button" type="submit" disabled={busy || !text.trim()}>
            {busy ? (
              <>
                <i className="waiting" /> Marking your answer
              </>
            ) : (
              'Check my answer'
            )}
          </button>
          {KEYBOARD && !busy && <span className="note">Enter to send, Shift+Enter for a new line</span>}
        </div>
      )}
      {error && (
        <p className="said" data-tone="bad" role="alert">
          {error}
        </p>
      )}
      {verdict}
    </form>
  );
}
