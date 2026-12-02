import { DEFAULT_DEPTH, DEPTH_LABEL, DEPTHS, DIFFICULTIES, DIFFICULTY_LABEL, TOPIC_MAX_LENGTH, type CourseView, type Depth, type Difficulty } from '@pooplessons/lessons';
import { useEffect, useState, type SubmitEvent, useRef } from 'react';
import { api, ApiError, said } from '../client/api';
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
 * The card a course is started from. It asks for a topic, then how much of it
 * is known already, then (for a visitor) for an account to keep the lessons
 * in. The front page and the courses page both use it.
 */
export function StartCourse({ me, refresh, picked }: Account & { /** A topic chosen elsewhere on the page, such as from the suggestions: it goes in the box and straight to the question. */ picked?: { topic: string; turn: number } }) {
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
    if (step === 'level' && !box.open) box.showModal();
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
    if (!me) {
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
      const chosen = depthPick ?? pendingDepth();
      const { course } = await api.post<{ course: CourseView }>('/api/courses', { topic: asked, difficulty: level, ...(chosen ? { depth: chosen } : {}) });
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

  return (
    <>
      <form className="topic-bar" onSubmit={ask}>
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
        aria-label="One quick question"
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
          <div className="stack" style={{ '--gap': '1.4rem' } as React.CSSProperties}>
            <h2 className="form-title">One quick question</h2>
            <p className="level-ask">
              <strong>{topic.trim()}</strong>
              How much of this do you know already?
            </p>
            <div className="choices" role="group" aria-label="How much you know already">
              {DIFFICULTIES.map((level) => (
                <button key={level} type="button" className="choice" aria-pressed={busy && difficulty === level} disabled={busy} onClick={() => void begin(level)}>
                  <b>{DIFFICULTY_LABEL[level]}</b>
                  <span>{LEVEL_MEANS[level]}</span>
                </button>
              ))}
            </div>
            {/* How the lessons read is a standing choice, so it is a small thing here and not a third question. */}
            {!busy && (
              <label className="written-as">
                <span>Written</span>
                <select value={depth} onChange={(event) => setDepthPick(event.target.value as Depth)}>
                  {DEPTHS.map((choice) => (
                    <option key={choice} value={choice}>
                      {DEPTH_LABEL[choice]}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {error && (
              <p className="said" data-tone="bad" role="alert">
                {error.message} {atLimit && !IN_APP && <a href="/settings/">See Pro</a>}
              </p>
            )}
            {busy ? (
              <p className="note" style={{ textAlign: 'center' }}>
                <i className="waiting" /> Planning your course. The plan comes first, then your first lesson.
              </p>
            ) : (
              <p className="note level-ways">
                <button type="button" className="textlink" onClick={changeTopic}>
                  &larr; Change the topic
                </button>
                {/* Not sure, or not bothered: the middle answer is a fair place to start, and the lessons adjust from there. */}
                <button type="button" className="textlink" onClick={() => void begin('intermediate')}>
                  Skip
                </button>
              </p>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
