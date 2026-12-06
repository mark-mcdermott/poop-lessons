import { DEFAULT_DEPTH, DEPTH_LABEL, DEPTH_MEANS, DEPTHS, DIFFICULTIES, DIFFICULTY_LABEL, TOPIC_MAX_LENGTH, type CourseView, type Depth, type Difficulty } from '@pooplessons/lessons';
import { useEffect, useState, type SubmitEvent, useRef } from 'react';
import { api, ApiError, said } from '../client/api';
import { beginAsGuest } from '../client/guest';
import { forgetKept } from '../client/kept';
import type { Account } from '../client/useMe';
import { IN_APP } from '../client/server';
import { AuthForm } from './AuthForm';

/** The topic the box suggests, and takes if nothing is typed. */
const IN_THE_BOX = 'How to read binary';

/** Where a topic typed before logging in waits, so it is still there after the email link. */
export const PENDING = 'pooplessons:topic';
/** And the level picked for it, kept the same way. */
const PENDING_LEVEL = 'pooplessons:level';
/** And how it is to be written, if that was changed. */
const PENDING_DEPTH = 'pooplessons:depth';

/** What was chosen before logging in, if anything was and it is still a choice there is. */
function pendingDepth(): Depth | null {
  const kept = window.localStorage.getItem(PENDING_DEPTH) as Depth | null;
  return kept && DEPTHS.includes(kept) ? kept : null;
}

/** What each starting level means for the lessons, in a line. */
const LEVEL_MEANS: Record<Difficulty, string> = {
  beginner: 'Start from the very beginning.',
  intermediate: 'Skip the basics and build on them.',
  advanced: 'Go straight to the hard parts.',
};

/**
 * One question with three answers side by side, one of them picked already,
 * and under them a line saying what the picked one means.
 */
function Pick<T extends string>({
  title,
  choices,
  label,
  means,
  value,
  busy,
  onPick,
}: {
  title: string;
  choices: readonly T[];
  label: Record<T, string>;
  means: Record<T, string>;
  value: T;
  busy: boolean;
  onPick: (choice: T) => void;
}) {
  return (
    <fieldset className="pick" disabled={busy}>
      <legend>{title}</legend>
      <div className="pick-row" role="radiogroup" aria-label={title}>
        {choices.map((choice) => (
          <button key={choice} type="button" role="radio" aria-checked={value === choice} onClick={() => onPick(choice)}>
            {label[choice]}
          </button>
        ))}
      </div>
      <p className="note" aria-live="polite">
        {means[value]}
      </p>
    </fieldset>
  );
}

/**
 * The card a course is started from. It asks for a topic, then how much of it
 * is known already and how the lessons should read (both answered in advance,
 * so one press carries on), then (for a visitor) for an account to keep the
 * lessons in. The front page and the courses page both use it.
 */
export function StartCourse({
  me,
  refresh,
  picked,
  bare,
}: Account & {
  /** A topic chosen elsewhere on the page, such as from the suggestions: it goes in the box and straight to the question. */
  picked?: { topic: string; turn: number };
  /** Leaves the box out: a page that only offers topics to pick, such as the end of a course, has the questions and nothing to type in. */
  bare?: boolean;
}) {
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('beginner');
  // How the lessons are written: the account's choice, until it is changed here. Null while nothing has been changed.
  const [depthPick, setDepthPick] = useState<Depth | null>(() => pendingDepth());
  const depth = depthPick ?? me?.depth ?? DEFAULT_DEPTH;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [wantsAccount, setWantsAccount] = useState(false);
  const topicBox = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const go = useRef<HTMLButtonElement>(null);
  const pressedOutside = useRef(false);

  /** Whether a press landed on the dimmed page around the box and not on the box. */
  function outside(event: React.MouseEvent): boolean {
    const box = dialog.current?.getBoundingClientRect();
    if (!box || event.target !== dialog.current) return false;
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  }
  // The form asks one thing at a time: the topic, then how much of it is known already.
  const [step, setStep] = useState<'topic' | 'level'>('topic');
  // Set once a level has been picked and an account is all that is missing.
  const resume = useRef(false);

  useEffect(() => {
    const waiting = window.localStorage.getItem(PENDING);
    if (!waiting) return;
    setTopic(waiting);
    const level = window.localStorage.getItem(PENDING_LEVEL) as Difficulty | null;
    if (level && DIFFICULTIES.includes(level)) {
      setDifficulty(level);
      setStep('level');
      // Only the link in the confirmation email carries straight on; any other visit just shows the question again.
      resume.current = new URLSearchParams(window.location.search).has('verified');
    }
  }, []);

  // The question is in front of the page exactly while it is the step being asked.
  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (step === 'level' && !box.open) {
      box.showModal();
      go.current?.focus();
    }
    if (step === 'topic' && box.open) box.close();
  }, [step]);

  useEffect(() => {
    if (!picked) return;
    setTopic(picked.topic);
    setError(null);
    setStep('level');
  }, [picked?.turn]);

  // Back from logging in or confirming an email with everything already answered: carry on.
  useEffect(() => {
    if (!me || !resume.current) return;
    resume.current = false;
    const kept = window.localStorage.getItem(PENDING_LEVEL) as Difficulty | null;
    void begin(kept && DIFFICULTIES.includes(kept) ? kept : difficulty);
  }, [me]);

  /** The topic is in: ask how much of it is known. */
  function ask(event: SubmitEvent) {
    event.preventDefault();
    const asked = topic.trim();
    // Nothing typed: take the topic the box is suggesting. The next step names it and offers a way back.
    if (!asked) setTopic(IN_THE_BOX);
    else if (asked.length < 2) {
      topicBox.current?.focus();
      return;
    }
    setError(null);
    setStep('level');
  }

  /** Both answers are in: plan the course, or first ask for somewhere to keep it. */
  async function begin(level: Difficulty) {
    const asked = topic.trim() || window.localStorage.getItem(PENDING) || '';
    setDifficulty(level);
    // With no account, begin as a guest if that is open: the course is planned straight away and the account can
    // come later, or never. If it is not open, or the server would not have it, an account is asked for as before.
    let here = Boolean(me);
    if (!here) {
      setBusy(true);
      // The page is not told there is somebody here now: it would go off to their dashboard, and the course is still
      // to be planned. It finds out at the lesson, where this ends.
      here = await beginAsGuest();
      if (!here) setBusy(false);
    }
    if (!here) {
      window.localStorage.setItem(PENDING, asked);
      window.localStorage.setItem(PENDING_LEVEL, level);
      if (depthPick) window.localStorage.setItem(PENDING_DEPTH, depthPick);
      resume.current = true;
      setWantsAccount(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      // What was picked here, or before an account was made; failing both, what the account usually has.
      const chosen = depthPick ?? pendingDepth() ?? me?.depth ?? DEFAULT_DEPTH;
      const { course } = await api.post<{ course: CourseView }>('/api/courses', { topic: asked, difficulty: level, depth: chosen });
      window.localStorage.removeItem(PENDING);
      window.localStorage.removeItem(PENDING_LEVEL);
      window.localStorage.removeItem(PENDING_DEPTH);
      // The list of courses kept in this browser does not have the new one in it.
      forgetKept();
      window.location.assign(`/learn/?lesson=${course.nextLessonId}`);
    } catch (thrown) {
      window.localStorage.removeItem(PENDING_LEVEL);
      setError(thrown instanceof Error ? thrown : new Error(said(thrown)));
      setBusy(false);
    }
  }

  function changeTopic() {
    window.localStorage.removeItem(PENDING_LEVEL);
    resume.current = false;
    setWantsAccount(false);
    setError(null);
    setStep('topic');
  }

  const atLimit = error instanceof ApiError && error.code === 'course_limit';
  /** A guest has had what a guest may have today: the way on is an account, which keeps what they did. */
  const guestFull = error instanceof ApiError && error.code === 'guest_limit';

  return (
    <>
      <form className="topic-bar" onSubmit={ask} hidden={bare}>
        <input
          className="topic-input"
          ref={topicBox}
          value={topic}
          onChange={(event) => setTopic(event.target.value)}
          maxLength={TOPIC_MAX_LENGTH}
          placeholder={IN_THE_BOX}
          aria-label="What do you want to learn?"
        />
        <button className="arrow" type="submit" aria-label="Start learning">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12h15M13 6l6 6-6 6" />
          </svg>
        </button>
      </form>

      {/* The second question, and the account if one is needed, are asked in front of the page so the page itself stays as it was. */}
      <dialog
        className="ask"
        ref={dialog}
        onClose={changeTopic}
        aria-label="Two quick questions"
        // A press that starts and ends outside the box shuts it. One that starts inside, such as a drag to select text, does not.
        onMouseDown={(event) => (pressedOutside.current = outside(event))}
        onClick={(event) => {
          if (pressedOutside.current && outside(event) && !busy) dialog.current?.close();
          pressedOutside.current = false;
        }}
      >
        {!busy && (
          <button type="button" className="ask-shut" aria-label="Close" onClick={() => dialog.current?.close()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
        {wantsAccount && !me ? (
          <div className="stack">
            <AuthForm
              lead={`Your lessons on "${topic.trim()}" need somewhere to be kept. It is free.`}
              onSignedIn={() => void refresh().then(() => setWantsAccount(false))}
            />
            <p className="note level-ways">
              <button type="button" className="textlink" onClick={changeTopic}>
                &larr; Change the topic
              </button>
            </p>
          </div>
        ) : (
          <form
            className="stack"
            style={{ '--gap': '1.3rem' } as React.CSSProperties}
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void begin(difficulty);
            }}
          >
            <h2 className="form-title">Two quick questions</h2>
            <p className="level-ask">
              <strong>{topic.trim()}</strong>
              Both are answered already. Change them, or just start.
            </p>
            <Pick
              title="How much of this do you know already?"
              choices={DIFFICULTIES}
              label={DIFFICULTY_LABEL}
              means={LEVEL_MEANS}
              value={difficulty}
              busy={busy}
              onPick={setDifficulty}
            />
            <Pick title="How should the lessons read?" choices={DEPTHS} label={DEPTH_LABEL} means={DEPTH_MEANS} value={depth} busy={busy} onPick={setDepthPick} />
            {error && (
              <p className="said" data-tone="bad" role="alert">
                {error.message}
                {atLimit && !IN_APP && !me?.guest && (
                  <a className="said-next" href="/settings/#plan">
                    See Pro →
                  </a>
                )}
                {(guestFull || (atLimit && me?.guest)) && (
                  <a className="said-next" href="/login/?keep=1">
                    Make a free account →
                  </a>
                )}
              </p>
            )}
            {busy ? (
              <p className="note" style={{ textAlign: 'center' }}>
                <i className="waiting" /> Planning your course. The plan comes first, then your first lesson.
              </p>
            ) : (
              <>
                {/* It has the focus when the box opens, so Return alone carries on. */}
                <button className="button sunny" type="submit" ref={go}>
                  Start the course
                </button>
                <p className="note level-ways">
                  <button type="button" className="textlink" onClick={changeTopic}>
                    &larr; Change the topic
                  </button>
                </p>
              </>
            )}
          </form>
        )}
      </dialog>
    </>
  );
}
