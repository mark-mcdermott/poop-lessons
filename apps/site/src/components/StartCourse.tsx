import { DIFFICULTIES, DIFFICULTY_LABEL, TOPIC_MAX_LENGTH, type CourseView, type Difficulty } from '@pooplessons/lessons';
import { useEffect, useState, type SubmitEvent, useRef } from 'react';
import { api, ApiError, said } from '../client/api';
import { forgetKept } from '../client/kept';
import type { Account } from '../client/useMe';
import { IN_APP } from '../client/server';
import { AuthForm } from './AuthForm';
import { Cheer, WaveEdge } from './Mascot';

/** Topics to show off what can be asked for, and one more that sits in the box as its hint. */
const TRIES = ['History of hip-hop', 'Jazz theory', 'Synthesis and sound design', 'The French Revolution', 'Spanish conjugations', 'AI side hustles'];
const IN_THE_BOX = 'How to read binary';

/** Where a topic typed before logging in waits, so it is still there after the email link. */
export const PENDING = 'pooplessons:topic';
/** And the level picked for it, kept the same way. */
const PENDING_LEVEL = 'pooplessons:level';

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
export function StartCourse({ me, refresh }: Account) {
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('beginner');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [wantsAccount, setWantsAccount] = useState(false);
  const topicBox = useRef<HTMLInputElement>(null);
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
      resume.current = true;
      setWantsAccount(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { course } = await api.post<{ course: CourseView }>('/api/courses', { topic: asked, difficulty: level });
      window.localStorage.removeItem(PENDING);
      window.localStorage.removeItem(PENDING_LEVEL);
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
      <form className="sheet card stack" style={{ '--gap': '1.75rem' } as React.CSSProperties} onSubmit={ask}>
        {step === 'topic' ? (
          <>
            <h2 className="form-title cheer">
              <Cheer />
              Start a course
              <Cheer />
            </h2>
            <label className="field">
              <span>What do you want to learn?</span>
              <input
                className="topic-input"
                ref={topicBox}
                value={topic}
                onChange={(event) => setTopic(event.target.value)}
                maxLength={TOPIC_MAX_LENGTH}
                placeholder={IN_THE_BOX}
              />
            </label>
            <div className="form-go">
              <button className="button go" type="submit">
                Start learning &rarr;
              </button>
              <p className="form-facts note">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
                  <path d="M13 2 5 14h6l-1 8 9-12h-6z" />
                </svg>
                A lesson takes about 3 minutes. Free to start.
              </p>
            </div>
            {!topic && (
              <div className="tries-block">
                <p className="cheer">
                  <Cheer />
                  Or try one of these
                  <Cheer />
                </p>
                <ul className="tries note" aria-label="Topics to try">
                  {TRIES.map((example) => (
                    <li key={example}>
                      <button type="button" className="textlink" onClick={() => setTopic(example)}>
                        {example}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        ) : (
          <>
            <h2 className="form-title">One quick question</h2>
            <p className="level-ask">
              <strong>{topic.trim()}</strong>
              How much of this do you know already?
            </p>
            <div className="choices" role="group" aria-label="How much you know already">
              {DIFFICULTIES.map((level) => (
                <button key={level} type="button" className="choice" aria-pressed={(busy || wantsAccount) && difficulty === level} disabled={busy} onClick={() => void begin(level)}>
                  <b>{DIFFICULTY_LABEL[level]}</b>
                  <span>{LEVEL_MEANS[level]}</span>
                </button>
              ))}
            </div>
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
          </>
        )}
        <WaveEdge waves={7} className="wave-edge narrow" />
        <WaveEdge waves={13} className="wave-edge wide" />
      </form>

      {wantsAccount && !me && (
        <section className="sheet unroll">
          <AuthForm
            lead={`Your lessons on "${topic.trim()}" need somewhere to be kept. It is free.`}
            onSignedIn={() => void refresh().then(() => setWantsAccount(false))}
          />
        </section>
      )}

    </>
  );
}
