import type { AnswerResult, QuestionView } from '@pooplessons/lessons';
import { useEffect, useRef, useState } from 'react';
import { said } from '../client/api';
import { confetti, rightAnswer } from '../client/cheer';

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
}

/** One question, asked and then marked in place. Lessons and review both ask with it. */
export function Question({ question, result, scored, onAnswer }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState('');
  const shownAt = useRef(Date.now());
  // Set when an answer is sent from here, so only a fresh mark is cheered and not one shown again on a later visit.
  const fresh = useRef(false);
  const [flourish, setFlourish] = useState<number | null>(null);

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
    setError(null);
    fresh.current = true;
    try {
      await onAnswer({ ...given, responseMs: Date.now() - shownAt.current });
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setBusy(false);
    }
  }

  const verdict = result && (
    <div className="said unroll" data-tone={result.correct ? 'good' : scored ? 'bad' : undefined} data-cheer={flourish ?? undefined} role="status">
      <strong>{result.correct ? (scored ? 'Right.' : 'Good guess.') : scored ? 'Not this time.' : 'Not what happens.'}</strong>{' '}
      {result.feedback ?? result.explanation}
      {result.feedback && result.expectedAnswer && (
        <p style={{ margin: '0.5rem 0 0' }}>
          <strong>A good answer:</strong> {result.expectedAnswer}
        </p>
      )}
      {result.xp > 0 && <span className="note"> +{result.xp} XP</span>}
    </div>
  );

  if (question.kind === 'mcq') {
    return (
      <fieldset className="question stack">
        <legend>{question.prompt}</legend>
        <div className="options">
          {(question.options ?? []).map((option, index) => {
            const state = !result
              ? undefined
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
