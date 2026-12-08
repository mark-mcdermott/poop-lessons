import { DEFAULT_DEPTH, DEPTHS, TOPIC_MAX_LENGTH, type CourseView, type Depth, type Difficulty } from '@pooplessons/lessons';
import { useEffect, useState, type SubmitEvent, useRef } from 'react';
import { api, ApiError, said } from '../client/api';
import { beginAsGuest } from '../client/guest';
import { forgetKept } from '../client/kept';
import type { Account } from '../client/useMe';
import { IN_APP } from '../client/server';
import { focusTopic, START } from '../client/start';
import { timeZoneHere } from '../client/useMe';
import { writtenFor } from '../client/written';
import { AuthForm } from './AuthForm';
import { WaitBar } from './WaitBar';

/** The topic the box suggests, and takes if nothing is typed. */
const IN_THE_BOX = 'How to read binary';

/** Where a topic typed before logging in waits, so it is still there after the email link. */
export const PENDING = 'pooplessons:topic';
/** And how it is to be written, if that was changed. */
const PENDING_DEPTH = 'pooplessons:depth';

/** What was chosen before logging in, if anything was and it is still a choice there is. */
function pendingDepth(): Depth | null {
  const kept = window.localStorage.getItem(PENDING_DEPTH) as Depth | null;
  return kept && DEPTHS.includes(kept) ? kept : null;
}

/** What each starting level means for the lessons, in a line. */
export const LEVEL_MEANS: Record<Difficulty, string> = {
  beginner: 'Start from the very beginning.',
  intermediate: 'Skip the basics and build on them.',
  advanced: 'Go straight to the hard parts.',
};

/**
 * One question with three answers side by side, one of them picked already,
 * and under them a line saying what the picked one means.
 */
export function Pick<T extends string>({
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
 * The card a course is started from. It asks for a topic and nothing else:
 * the course is planned at once, pitched and written the way its reader
 * usually has it (or, for somebody new, from the beginning in plain words).
 * How it was written is said on its first lesson, where it can be changed.
 * A visitor who cannot begin as a guest is asked for an account to keep the
 * lessons in. The front page and the courses page both use it.
 */
/** About how long a course's plan takes to come back, for the bar shown while it does. */
const PLANNING_MS = 12_000;

export function StartCourse({
  me,
  refresh,
  picked,
  bare,
  onLater,
}: Account & {
  /** Given, a topic that has been typed can be put by for another day instead of started: this is told which. */
  onLater?: (topic: string) => Promise<void>;
  /** A topic chosen elsewhere on the page, such as from the suggestions: it is started straight away. */
  picked?: { topic: string; turn: number };
  /** Leaves the box out: a page that only offers topics to pick, such as the end of a course, has nothing to type in. */
  bare?: boolean;
}) {
  const [topic, setTopic] = useState('');
  // How much of it is known already, and how the lessons read: the account's usual answers, or the plainest for somebody new.
  const difficulty: Difficulty = me?.knows ?? 'beginner';
  const depth: Depth = pendingDepth() ?? me?.depth ?? DEFAULT_DEPTH;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [wantsAccount, setWantsAccount] = useState(false);
  // Whether the account is wanted because this network has begun as many guests as one may today.
  const [busyNetwork, setBusyNetwork] = useState(false);
  /** Whether the box in front of the page is showing: it is while a course is being planned, or something is wanted. */
  const [showing, setShowing] = useState(false);
  const topicBox = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  // Set when a topic is waiting for an account: once there is one, the course is planned.
  const resume = useRef(false);

  /** Whether a press landed on the dimmed page around the box and not on the box. */
  function outside(event: React.MouseEvent): boolean {
    const box = dialog.current?.getBoundingClientRect();
    if (!box || event.target !== dialog.current) return false;
    return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
  }

  useEffect(() => {
    const waiting = window.localStorage.getItem(PENDING);
    if (!waiting) return;
    setTopic(waiting);
    // Only the link in the confirmation email carries straight on; any other visit just leaves the topic in the box.
    resume.current = new URLSearchParams(window.location.search).has('verified');
  }, []);

  // Arrived by "Pick a topic" from another page: the box is where they asked to be.
  useEffect(() => {
    if (window.location.hash === START) focusTopic();
  }, []);

  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (showing && !box.open) box.showModal();
    if (!showing && box.open) box.close();
  }, [showing]);

  useEffect(() => {
    if (picked) void start(picked.topic);
  }, [picked?.turn]);

  // Back from logging in or confirming an email with a topic waiting: carry on.
  useEffect(() => {
    if (!me || !resume.current) return;
    resume.current = false;
    const waiting = window.localStorage.getItem(PENDING) ?? topic;
    if (waiting.trim()) void start(waiting);
  }, [me]);

  /** The arrow was pressed: plan the course, with nothing more asked. */
  function ask(event: SubmitEvent) {
    event.preventDefault();
    // Nothing typed: take the topic the box is suggesting.
    const asked = topic.trim() || IN_THE_BOX;
    if (asked.length < 2) {
      topicBox.current?.focus();
      return;
    }
    void start(asked);
  }

  /** Plans a course on a topic, or first asks for somewhere to keep it. */
  async function start(given: string) {
    const asked = given.trim();
    setTopic(asked);
    setError(null);
    setWantsAccount(false);
    setShowing(true);
    setBusy(true);
    // With no account, begin as a guest if that is open: the course is planned straight away and the account can
    // come later, or never. If it is not open, or the server would not have it, an account is asked for.
    // The page is not told there is somebody here now: it would go off to their dashboard, and the course is still
    // to be planned. It finds out at the lesson, where this ends.
    const began = me ? 'begun' : await beginAsGuest();
    if (began !== 'begun') {
      setBusyNetwork(began === 'busy');
      window.localStorage.setItem(PENDING, asked);
      resume.current = true;
      setBusy(false);
      setWantsAccount(true);
      return;
    }
    try {
      const { course } = await api.post<{ course: CourseView }>('/api/courses', { topic: asked, difficulty, depth, timeZone: timeZoneHere() ?? undefined });
      window.localStorage.removeItem(PENDING);
      window.localStorage.removeItem(PENDING_DEPTH);
      // The list of courses kept in this browser does not have the new one in it.
      forgetKept();
      window.location.assign(`/learn/?lesson=${course.nextLessonId}`);
    } catch (thrown) {
      setError(thrown instanceof Error ? thrown : new Error(said(thrown)));
      setBusy(false);
    }
  }

  function changeTopic() {
    window.localStorage.removeItem(PENDING);
    resume.current = false;
    setWantsAccount(false);
    setError(null);
    setShowing(false);
    topicBox.current?.focus();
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
        <button className="arrow" type="submit" aria-label="Start learning" disabled={busy}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 12h15M13 6l6 6-6 6" />
          </svg>
        </button>
      </form>
      {/* An idea that came while busy with something else: kept, not started. Only once there is something typed. */}
      {onLater && !bare && topic.trim().length >= 2 && (
        <p className="note later">
          Not now?{' '}
          <button
            type="button"
            className="textlink"
            onClick={() => {
              const kept = topic.trim();
              void onLater(kept).then(() => setTopic(''));
            }}
          >
            Save &ldquo;{topic.trim()}&rdquo; for later
          </button>
        </p>
      )}

      {/* While the course is planned, and if an account is needed or something went wrong, a box stands in front of the page so the page itself stays as it was. */}
      <dialog
        className="ask"
        ref={dialog}
        // Escape shuts it, except while a course is being planned: that is not stopped by looking away.
        onCancel={(event) => busy && event.preventDefault()}
        onClose={() => !busy && changeTopic()}
        aria-label={busy ? 'Planning your course' : 'Start a course'}
        // A press that starts and ends outside the box shuts it. One that starts inside, such as a drag to select text, does not.
        onMouseDown={(event) => (pressedOutside.current = outside(event))}
        onClick={(event) => {
          if (pressedOutside.current && outside(event) && !busy) changeTopic();
          pressedOutside.current = false;
        }}
      >
        {!busy && (
          <button type="button" className="ask-shut" aria-label="Close" onClick={changeTopic}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
        {wantsAccount && !me ? (
          <div className="stack">
            <AuthForm
              // The page said no account was needed. When one is after all, because of how many have begun here today, it says so.
              lead={
                busyNetwork
                  ? `A lot of people have started from your network today, so this one needs a free account. Your lessons on "${topic.trim()}" will be kept in it.`
                  : `Your lessons on "${topic.trim()}" need somewhere to be kept. It is free.`
              }
              onSignedIn={() => void refresh().then(() => setWantsAccount(false))}
            />
            <p className="note level-ways">
              <button type="button" className="textlink" onClick={changeTopic}>
                &larr; Change the topic
              </button>
            </p>
          </div>
        ) : (
          <div className="stack" style={{ '--gap': '1.1rem' } as React.CSSProperties}>
            <h2 className="form-title">{busy ? 'Planning your course' : 'That did not work'}</h2>
            <p className="level-ask">
              <strong>{topic.trim()}</strong>
              {busy && <> The plan comes first, then your first lesson.</>}
            </p>
            {/* The plan is the short wait of the two. How long it takes is not measured, so the bar goes by a guess and says no number. */}
            {busy && <WaitBar usualMs={PLANNING_MS} says={false} />}
            {busy && (
              <p className="note" style={{ textAlign: 'center', margin: 0 }}>
                {writtenFor(difficulty, depth)} You can change that when it opens.
              </p>
            )}
            {error && (
              <p className="said" data-tone="bad" role="alert">
                {error.message}
                {atLimit && !IN_APP && !me?.guest && (
                  <a className="said-next" href="/pricing/">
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
            {!busy && (
              <>
                {!atLimit && !guestFull && (
                  <button className="button sunny" type="button" onClick={() => void start(topic)}>
                    Try again
                  </button>
                )}
                <p className="note level-ways">
                  <button type="button" className="textlink" onClick={changeTopic}>
                    &larr; Change the topic
                  </button>
                </p>
              </>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
