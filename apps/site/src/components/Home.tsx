import { DIFFICULTIES, DIFFICULTY_LABEL, TOPIC_MAX_LENGTH, type CourseSummary, type CourseView, type Difficulty } from '@pooplessons/lessons';
import { useEffect, useState, type SubmitEvent } from 'react';
import { api, ApiError, said } from '../client/api';
import type { Account } from '../client/useMe';
import { IN_APP } from '../client/server';
import { AuthForm } from './AuthForm';
import { MOTTO } from '../brand';
import { Mascot } from './Mascot';

/** Topics to show off what can be asked for. Six are offered at a time and one more sits in the box. */
const TOPICS = [
  'The French Revolution',
  'Why we dream',
  'Inside a black hole',
  'How jazz works',
  'How to spot a forgery',
  'How computers think',
  'Why money exists',
  'The secret life of fungi',
  'The history of hip-hop',
  'How to read music',
  'Why cats purr',
  'How memory works',
];

/** Seven of the topics, in a new order each visit. */
function someTopics(): string[] {
  const all = [...TOPICS];
  for (let index = all.length - 1; index > 0; index--) {
    const other = Math.floor(Math.random() * (index + 1));
    [all[index], all[other]] = [all[other]!, all[index]!];
  }
  return all.slice(0, 7);
}

/** The motto in two parts: its first word, and the rest, which gets the highlighter. */
const [mottoStart, mottoEnd] = [MOTTO.split(' ')[0], MOTTO.split(' ').slice(1).join(' ')];

/** Where a topic typed before logging in waits, so it is still there after the email link. */
const PENDING = 'pooplessons:topic';

function Squares({ course }: { course: CourseSummary }) {
  return (
    <span className="squares" aria-hidden="true">
      {Array.from({ length: course.lessonsTotal }, (_, index) => (
        <i key={index} data-state={index < course.lessonsCompleted ? 'done' : index === course.lessonsCompleted ? 'here' : undefined} />
      ))}
    </span>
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
  const [[inTheBox, ...tries]] = useState(() => someTopics() as [string, ...string[]]);

  useEffect(() => {
    const waiting = window.localStorage.getItem(PENDING);
    if (waiting) setTopic(waiting);
  }, []);

  useEffect(() => {
    if (!me) return;
    api
      .get<{ courses: CourseSummary[] }>('/api/courses')
      .then((answer) => setCourses(answer.courses))
      .catch(() => setCourses([]));
  }, [me]);

  async function start(event?: SubmitEvent) {
    event?.preventDefault();
    const asked = topic.trim();
    if (asked.length < 2) return;
    if (!me) {
      window.localStorage.setItem(PENDING, asked);
      setWantsAccount(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const { course } = await api.post<{ course: CourseView }>('/api/courses', { topic: asked, difficulty });
      window.localStorage.removeItem(PENDING);
      window.location.assign(`/learn/?lesson=${course.nextLessonId}`);
    } catch (thrown) {
      setError(thrown instanceof Error ? thrown : new Error(said(thrown)));
      setBusy(false);
    }
  }

  const atLimit = error instanceof ApiError && error.code === 'course_limit';

  return (
    <main className="wrap stack" style={{ '--gap': '2.5rem' } as React.CSSProperties}>
      <section className="hero">
        <img className="professor" src="/brand/professor-poo.webp?v=2" width={725} height={900} alt="Professor Poo, a cheerful poop in glasses and a varsity sweater, holding a book" />
        <div className="hero-side">
          <p className="hero-name" aria-hidden="true">
            <Mascot />
            pooplessons
          </p>
          <div className="scroll">
            <img src="/brand/scroll.webp" width={2087} height={674} alt="" />
            <p>
              <span>
                {mottoStart} <span className="stroke">{mottoEnd}</span>
              </span>
            </p>
          </div>
          <h1 className="hero-line">Learn anything, one sitting at a time.</h1>
        </div>
        {!me && (
          <p className="hero-copy">
            Name a topic. Professor Poo turns it into a short course and hands you one lesson at a time. Each takes about three
            minutes, which is just long enough for a productive bathroom break.
          </p>
        )}
      </section>

      <div>
      <div className="holder" />
      <form className="sheet stack" style={{ '--gap': '1.75rem' } as React.CSSProperties} onSubmit={start}>
        <h2 className="form-title">Start a course</h2>
        <label className="field">
          <span>What do you want to learn?</span>
          <input
            className="topic-input"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
            maxLength={TOPIC_MAX_LENGTH}
            placeholder={inTheBox}
            disabled={busy}
          />
        </label>
        <fieldset className="levels">
          <legend>How much do you know already?</legend>
          {DIFFICULTIES.map((level) => (
            <label key={level}>
              <input type="radio" name="level" checked={difficulty === level} onChange={() => setDifficulty(level)} disabled={busy} />
              <span>{DIFFICULTY_LABEL[level]}</span>
            </label>
          ))}
        </fieldset>
        {error && (
          <p className="said" data-tone="bad" role="alert">
            {error.message} {atLimit && !IN_APP && <a href="/account/">See Pro</a>}
          </p>
        )}
        <div className="form-go">
          <button className="button big" type="submit" disabled={busy || topic.trim().length < 2}>
            {busy ? (
              <>
                <i className="waiting" /> Planning your course
              </>
            ) : (
              'Start this course'
            )}
          </button>
        </div>
        {busy && <p className="note">This takes a few seconds. The plan comes first, then your first lesson.</p>}
        {!topic && !busy && (
          <div className="tries-block">
            <p className="note">Or try one of these</p>
            <ul className="tries note" aria-label="Topics to try">
              {tries.map((example) => (
                <li key={example}>
                  <button type="button" className="textlink" onClick={() => setTopic(example)}>
                    {example}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>
      </div>

      {wantsAccount && !me && (
        <section className="sheet unroll">
          <AuthForm
            lead={`Your lessons on "${topic.trim()}" need somewhere to be kept. It is free.`}
            onSignedIn={() => void refresh().then(() => setWantsAccount(false))}
          />
        </section>
      )}

      {me && me.reviewsDue > 0 && (
        <a className="sheet course-card" href="/review/">
          <h3>
            {me.reviewsDue} {me.reviewsDue === 1 ? 'question is' : 'questions are'} due to come back
          </h3>
          <span className="tag" data-tone="next">
            Review now
          </span>
          <span className="note">A minute of review is how the last lessons stick.</span>
        </a>
      )}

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
