import { DIFFICULTIES, DIFFICULTY_LABEL, TOPIC_MAX_LENGTH, type CourseSummary, type CourseView, type Difficulty } from '@pooplessons/lessons';
import { useEffect, useState, type SubmitEvent, useRef } from 'react';
import { api, ApiError, said } from '../client/api';
import type { Account } from '../client/useMe';
import { IN_APP } from '../client/server';
import { AuthForm } from './AuthForm';
import { MOTTO } from '../brand';
import { Cheer, WaveEdge } from './Mascot';

/** Topics to show off what can be asked for, and one more that sits in the box as its hint. */
const TRIES = ['History of hip-hop', 'Jazz theory', 'Synthesis and sound design', 'The French Revolution', 'Spanish conjugations', 'AI side hustles'];
const IN_THE_BOX = 'How to read binary';

/** The motto in two parts: its first word, and the rest, which gets the highlighter. */
const [mottoStart, mottoEnd] = [MOTTO.split(' ')[0], MOTTO.split(' ').slice(1).join(' ')];

/** Where a topic typed before logging in waits, so it is still there after the email link. */
const PENDING = 'pooplessons:topic';
/** And the level picked for it, kept the same way. */
const PENDING_LEVEL = 'pooplessons:level';

/** What each starting level means for the lessons, in a line. */
const LEVEL_MEANS: Record<Difficulty, string> = {
  beginner: 'Start from the very beginning.',
  intermediate: 'Skip the basics and build on them.',
  advanced: 'Go straight to the hard parts.',
};

function Squares({ course }: { course: CourseSummary }) {
  return (
    <span className="squares" aria-hidden="true">
      {Array.from({ length: course.lessonsTotal }, (_, index) => (
        <i key={index} data-state={index < course.lessonsCompleted ? 'done' : index === course.lessonsCompleted ? 'here' : undefined} />
      ))}
    </span>
  );
}

/** The course to carry on with, as the first thing a returning learner sees. */
function Continue({ course }: { course: CourseSummary | null }) {
  if (!course) return <section className="sheet continue" aria-busy="true" />;
  return (
    <section className="sheet stack continue" style={{ '--gap': '0.9rem' } as React.CSSProperties}>
      <p className="note">Pick up where you left off</p>
      <h1>{course.title}</h1>
      <Squares course={course} />
      <div>
        <a className="button go" href={`/learn/?lesson=${course.nextLessonId}`}>
          Lesson {course.lessonsCompleted + 1} of {course.lessonsTotal} &rarr;
        </a>
      </div>
    </section>
  );
}

/** The front page: the box a topic goes in, and under it the courses already started. */
export function Home({ me, refresh }: Account) {
  const [topic, setTopic] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>('beginner');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [wantsAccount, setWantsAccount] = useState(false);
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  const topicBox = useRef<HTMLInputElement>(null);
  // Someone with a course on the go has come back to carry on with it: that comes first, and the form waits to be asked for.
  const returning = !!me && me.coursesUnderWay > 0;
  const [adding, setAdding] = useState(false);

  // The form asks one thing at a time: the topic, then how much of it is known already.
  const [step, setStep] = useState<'topic' | 'level'>('topic');
  // Set once a level has been picked and an account is all that is missing.
  const resume = useRef(false);

  useEffect(() => {
    const waiting = window.localStorage.getItem(PENDING);
    if (!waiting) return;
    setTopic(waiting);
    setAdding(true);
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

  useEffect(() => {
    if (!me) return;
    api
      .get<{ courses: CourseSummary[] }>('/api/courses')
      .then((answer) => setCourses(answer.courses))
      .catch(() => setCourses([]));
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

  const review = me && me.reviewsDue > 0 && (
        <a className="sheet course-card" href="/review/">
          <h3>
            {me.reviewsDue} {me.reviewsDue === 1 ? 'question is' : 'questions are'} due to come back
          </h3>
          <span className="tag" data-tone="next">
            Review now
          </span>
          <span className="note">A minute of review is how the last lessons stick.</span>
        </a>
      );

  return (
    <main className="wrap stack" style={{ '--gap': returning ? '2.5rem' : '4.5rem' } as React.CSSProperties}>
      {returning && <Continue course={courses?.find((course) => course.nextLessonId) ?? null} />}
      {returning && review}
      {returning && !adding && (
        <div className="form-go">
          <button type="button" className="button" onClick={() => setAdding(true)}>
            Start a new course
          </button>
        </div>
      )}

      {!returning && (
      <section className="hero">
        <p className="hero-title">Poop Lessons</p>
        <img className="professor" src="/brand/professor-poo.webp?v=2" width={725} height={900} alt="Professor Poo, a cheerful poop in glasses and a varsity sweater, holding a book" />
        <div className="scroll">
          <img src="/brand/scroll.webp" width={2087} height={674} alt="" />
          <p>
            <span>
              {mottoStart} <span className="stroke">{mottoEnd}</span>
            </span>
          </p>
        </div>
        <div className="hero-words">
          <h1 className="hero-line">Learn anything, one sitting at a time.</h1>
          {!me && (
            <p className="hero-copy">
              Pick any topic. Professor Poo turns it into bite-sized lessons and quizzes you can finish in about three minutes.
            </p>
          )}
        </div>
      </section>
      )}

      {(!returning || adding) && (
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
                {error.message} {atLimit && !IN_APP && <a href="/account/">See Pro</a>}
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
      )}

      {wantsAccount && !me && (
        <section className="sheet unroll">
          <AuthForm
            lead={`Your lessons on "${topic.trim()}" need somewhere to be kept. It is free.`}
            onSignedIn={() => void refresh().then(() => setWantsAccount(false))}
          />
        </section>
      )}

      {!returning && review}

      {me && courses && courses.length > 0 && (
        <section>
          <div className="roll">
            <h2 className="roll-head">Your courses</h2>
            {courses.map((course) => (
              <div key={course.id} className="course-card">
                <h3>
                  <a href={course.nextLessonId ? `/learn/?lesson=${course.nextLessonId}` : `/course/?id=${course.id}`}>{course.title}</a>
                </h3>
                {course.nextLessonId ? (
                  <span className="tag" data-tone="next">
                    Lesson {course.lessonsCompleted + 1} of {course.lessonsTotal}
                  </span>
                ) : (
                  <span className="tag" data-tone="good">
                    Finished
                  </span>
                )}
                <Squares course={course} />
                <a className="note" href={`/course/?id=${course.id}`}>
                  All lessons
                </a>
              </div>
            ))}
            {me.courseLimit !== null && (
              <p className="note roll-foot">
                {me.coursesUnderWay} of {me.courseLimit} free courses under way.
              </p>
            )}
          </div>
        </section>
      )}

      {me && courses && courses.length === 0 && <p className="note slip">No courses yet. Name a topic above to start your first.</p>}
    </main>
  );
}
