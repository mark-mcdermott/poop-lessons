import { sure } from './Sure';
import type { AnswerResult, LessonCompletion, LessonView, LessonWait, SceneView, SegmentKind } from '@pooplessons/lessons';
import { CHAPTER_TUTOR_INVITE, scenePath, tutorInvite } from '@pooplessons/lessons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError, said } from '../client/api';
import { LESSON_DONE } from '../brand';
import { confetti } from '../client/cheer';
import { freshen, take, useKept } from '../client/kept';
import { resumeAt } from '../client/place';
import { useQuery, type Account } from '../client/useMe';
import { Markdown } from './Markdown';
import { LessonFeedbackBox } from './LessonFeedbackBox';
import { Question, type Given } from './Question';
import { StartCourse } from './StartCourse';
import { TutorPanel, type FreeTutor } from './TutorPanel';
import { WaitBar } from './WaitBar';
import { Lookup } from './Lookup';
import { SittingTimer } from './SittingTimer';
import { WrittenLine } from './WrittenLine';

/**
 * What skipping gives up, said where it is offered. Skipping is allowed and nothing is lost by it but this: the
 * next lessons step up or ease off by how the last answers went (see `pacing.ts`), and with no answers they
 * cannot, so they stay as the course was set.
 */
const SKIP_COSTS = 'Fine to skip. Your answers are how later lessons adjust to you, so without them they stay more general.';

/** How often the page asks after a lesson that is still being written. */
const POLL_MS = 2500;
/** How long somebody is on a chapter before they count as reading it. */
const CHAPTER_READING_MS = 40_000;

const WAITING = ['Writing your lesson', 'Unrolling a fresh sheet', 'Checking the facts twice', 'Nearly there'];

/**
 * The professor for a moment of a lesson. There are two of him for each, and
 * lessons take them turn about, so two lessons running do not look the same.
 * Trying it yourself has no picture of its own: it borrows the explaining
 * one the lesson is not using.
 */
function artFor(moment: SegmentKind | 'done', position: number): string {
  const [first, second] = position % 2 === 0 ? ['a', 'b'] : ['b', 'a'];
  // A lesson opens by saying what it is about, so its first sheet has the professor with his book, as a sheet of
  // explaining does, and not scratching his head at a riddle.
  return moment === 'apply' || moment === 'hook' ? `/professor/moment/mechanism-${second}.webp` : `/professor/moment/${moment}-${first}.webp`;
}

/**
 * The Professor at the head of a sheet: at something to do with the lesson, if there is such a scene, and
 * otherwise in the pose for the moment. A scene shows something, so it is described to somebody who cannot see
 * it; a pose is only company, and is passed over.
 */
function Art({ scene, src }: { scene: SceneView | null; src: string }) {
  // A scene whose picture will not load gives way to the pose, so a sheet never opens with a broken frame.
  const [lost, setLost] = useState(false);
  if (scene && !lost) {
    return <img className="segment-art scene-art" src={scenePath(scene)} width={scene.width} height={scene.height} alt={scene.alt} onError={() => setLost(true)} />;
  }
  return <img className="segment-art" src={src} width={440} height={440} alt="" />;
}

/** Whether two pieces of text say the same thing word for word, whatever their marks and spacing. */
function sameWords(one: string, other: string): boolean {
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return plain(one) !== '' && plain(one) === plain(other);
}

/** A lesson, one part to a sheet. Each part's questions are answered before the next part is torn off. */
export function LessonPage({ me, refresh }: Account) {
  const id = useQuery('lesson');
  // Come to from the list of things to go through again: it opens at its first sheet, not its last.
  const fromTheTop = useQuery('again') !== null;
  // The lesson a detour was taken from, to go back to. It is only ever used as the name of a lesson in a link: the
  // server decides whether that lesson is this reader's when the link is followed.
  const cameFrom = useQuery('back');
  const back = cameFrom && /^[0-9a-f-]{36}$/i.test(cameFrom) ? `/learn/?lesson=${cameFrom}` : null;
  const [lesson, setLesson] = useState<LessonView | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** True when the lesson was refused because a guest has had a guest's lessons for the day: the way on is an account. */
  const [guestFull, setGuestFull] = useState(false);
  const [at, setAt] = useState(0);
  const [results, setResults] = useState<Record<string, AnswerResult>>({});
  const [done, setDone] = useState<LessonCompletion | null>(null);
  // At the end of a course: a few topics that carry on from it, asked for once the course is finished and not before.
  const [courseDone, setCourseDone] = useState<string | null>(null);
  const { data: next } = useKept<{ topics: string[] }>(courseDone ? `/api/courses/${courseDone}/next` : null);
  const [picked, setPicked] = useState<{ topic: string; turn: number }>();
  const [finishing, setFinishing] = useState(false);
  const [tutor, setTutor] = useState(false);
  // The tutor is Pro's, and everybody else may have a few questions a day to try it with. A note about who is here
  // kept from before this was so has no number in it, and counts as none until the server answers.
  const tutorPerDay = me?.tier === 'pro' ? null : (me?.tutorPerDay ?? 0);
  const mayAsk = Boolean(me) && tutorPerDay !== 0;
  const freeTutor: FreeTutor | null = me && tutorPerDay !== null && tutorPerDay > 0 ? { perDay: tutorPerDay, guest: me.guest, canBuy: me.billingOpen } : null;
  const [waited, setWaited] = useState(0);
  /** What to show while the lesson is being written: asked for apart from the lesson, which may not answer until it is. */
  const [wait, setWait] = useState<LessonWait | null>(null);
  /** Something to say about a second telling that could not be had. */
  const [notice, setNotice] = useState<string | null>(null);
  const sheet = useRef<HTMLElement>(null);
  /** The lesson whose next one has been asked for ahead, so it is asked for once. */
  const askedAhead = useRef<string | null>(null);

  const load = useCallback(
    async (retry = false) => {
      if (!id) return;
      try {
        // The page before this one may have fetched the lesson already. A copy that recent, and written, is used as it is.
        const ahead = retry ? undefined : take<{ lesson: LessonView }>(`/api/lessons/${id}`);
        const { lesson: loaded } = ahead?.lesson.status === 'ready' ? ahead : await api.get<{ lesson: LessonView }>(`/api/lessons/${id}${retry ? '?retry=1' : ''}`);
        setLesson(loaded);
        if (loaded.status === 'ready') {
          setAt(fromTheTop && loaded.completed ? 0 : resumeAt(loaded));
          setResults(Object.fromEntries(loaded.segments.flatMap((segment) => segment.questions.flatMap((question) => (question.answered ? [[question.id, question.answered]] : [])))));
        }
      } catch (thrown) {
        setGuestFull(thrown instanceof ApiError && thrown.code === 'guest_limit');
        setError(said(thrown));
      }
    },
    [id, fromTheTop],
  );

  useEffect(() => {
    if (me && id) void load();
  }, [me, id, load]);

  // Still no lesson after a moment, or one that is not written: find out what to show for the wait. A lesson
  // that was ready never asks.
  const unwritten = lesson ? lesson.status === 'writing' || lesson.status === 'pending' : true;
  useEffect(() => {
    if (!me || !id || !unwritten || error) return;
    let gone = false;
    const timer = window.setTimeout(() => {
      api
        .get<{ wait: LessonWait }>(`/api/lessons/${id}/wait`)
        .then(({ wait: found }) => {
          if (!gone) setWait(found);
        })
        .catch(() => undefined);
    }, 700);
    return () => {
      gone = true;
      window.clearTimeout(timer);
    };
  }, [me, id, unwritten, error]);

  // A lesson somebody else is writing: ask again shortly, and change what the wait says.
  useEffect(() => {
    if (lesson?.status !== 'writing' && lesson?.status !== 'pending') return;
    const timer = window.setTimeout(() => {
      setWaited((count) => count + 1);
      void load();
    }, POLL_MS);
    return () => window.clearTimeout(timer);
  }, [lesson, load, waited]);

  useEffect(() => {
    sheet.current?.focus({ preventScroll: true });
    setTutor(false);
  }, [at, done]);

  // The part being read is kept with the account as it changes, so the lesson opens there on any machine.
  // If the keeping fails, nothing is lost but the bookmark, and the reader is not told.
  const ready = lesson?.status === 'ready';
  useEffect(() => {
    if (!ready || !id || lesson?.format !== 'steps' || lesson.place === at) return;
    void api.post(`/api/lessons/${id}/place`, { at }).catch(() => undefined);
  }, [at, ready, id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Once this lesson is being read, the next can be written, so that it is there when it is asked for and its
  // reader does not sit through the writing. "Being read" is past the first sheet, or for a chapter, which has no
  // sheets, most of a minute on the page: somebody who opens a lesson and leaves has nothing written for them.
  const format = lesson?.format;
  useEffect(() => {
    if (!ready || !id || askedAhead.current === id) return;
    const ask = () => {
      askedAhead.current = id;
      void api.post(`/api/lessons/${id}/ahead`).catch(() => undefined);
    };
    if (format === 'steps') {
      if (at >= 1) ask();
      return;
    }
    const timer = window.setTimeout(ask, CHAPTER_READING_MS);
    return () => window.clearTimeout(timer);
  }, [at, ready, id, format]);

  /** Back to the first sheet of a lesson that is finished, to go through it once more. */
  function readAgain() {
    setDone(null);
    setAt(0);
    window.scrollTo({ top: 0 });
  }

  /** Puts this lesson on the list of things to come back to. */
  async function comeBack() {
    if (!lesson || lesson.listed) return;
    setLesson({ ...lesson, listed: true });
    try {
      await api.post('/api/list', { lessonId: lesson.id });
      freshen('/api/list');
    } catch (thrown) {
      setLesson({ ...lesson, listed: false });
      setNotice(said(thrown));
    }
  }

  /** Has the lesson written a second time, another way. The first telling's answers go with it, so it is asked first. */
  async function anotherWay() {
    if (!lesson || !id) return;
    if (!(await sure({ title: 'Write this lesson another way?', body: 'It takes about half a minute. The new version has new questions; your score, XP and streak stay as they are. This can be done once per lesson.', yes: 'Write it again' }))) return;
    setNotice(null);
    setDone(null);
    setResults({});
    setLesson({ ...lesson, status: 'writing' });
    try {
      await api.post(`/api/lessons/${id}/again`);
    } catch (thrown) {
      setNotice(said(thrown));
    }
    await load();
    freshen('/api/list');
  }

  /** Ways to have another go at a lesson that is finished. */
  const again = lesson?.completed ? (
    <div className="again">
      <button type="button" className="textlink" onClick={comeBack} disabled={lesson.listed}>
        {lesson.listed ? 'On your list to come back to ✓' : 'Come back to this one later'}
      </button>
      {!lesson.retold && (
        <button type="button" className="textlink" onClick={anotherWay}>
          Try a different explanation
        </button>
      )}
    </div>
  ) : null;

  if (id === null || error) {
    return (
      <main className="wrap">
        {guestFull ? (
          // A guest out of lessons for the day. What they have done is kept by making the account, so that is the button.
          <section className="sheet stack" style={{ '--gap': '1rem' } as React.CSSProperties}>
            <h2>That is today&rsquo;s lessons for a guest</h2>
            <p>A free account takes an email address and nothing else. Everything you have done so far goes with you, and you can carry straight on.</p>
            <div style={{ display: 'flex', gap: '0.75rem 1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <a className="button" href="/login/?keep=1">
                Make a free account
              </a>
              <a className="textlink" href="/courses/">
                Back to your courses
              </a>
            </div>
          </section>
        ) : (
          <p className="sheet">
            {error ?? 'No lesson was named.'}{' '}
            <a className="textlink" href="/courses/">
              Back to your courses
            </a>
          </p>
        )}
      </main>
    );
  }
  /** The card shown while a lesson is being written: how far along, what it will be, and the course it is part of. */
  const waitingCard = (
    <section className="sheet stack" aria-live="polite">
      <h2>{WAITING[Math.min(waited, WAITING.length - 1)]}</h2>
      {/* Keyed by the lesson, so a second writing of it starts a bar of its own. */}
      {wait ? <WaitBar key={id} usualMs={wait.usualMs} startedMs={wait.elapsedMs} /> : <div className="wait-bar" aria-hidden="true"><div className="wait-track" /></div>}
      {wait && (
        <>
          <p>
            <strong>In this lesson:</strong> {wait.aim}
          </p>
          {wait.plan.length > 1 && (
            <div className="wait-plan">
              <b>Where it sits in {wait.courseTitle}</b>
              <ol>
                {wait.plan.map((entry, index) => (
                  <li key={index} data-state={index < wait.position ? 'done' : index === wait.position ? 'here' : undefined}>
                    {entry.title}
                  </li>
                ))}
              </ol>
            </div>
          )}
        </>
      )}
      <p className="note">Each lesson is written fresh, just before you read it, so it can build on how the last one went.</p>
    </section>
  );

  // No lesson yet. One that has to be written does not answer until it is, so after a moment the wait is shown from
  // what is known of it; one already written is there before the moment is up, and nothing flashes.
  if (!lesson) {
    if (!wait) return <main className="wrap" aria-busy="true" />;
    return (
      <main className="wrap stack">
        <header className="page-head">
          <p className="eyebrow">
            {wait.courseTitle}, lesson {wait.position + 1} of {wait.plan.length}
          </p>
          <h1>{wait.title}</h1>
        </header>
        {waitingCard}
      </main>
    );
  }

  // The lessons either side of this one. A phone's lesson is a long way from top to bottom, so the same two links
  // stand at both ends of it. Going back to a lesson that is finished changes nothing about this one.
  const hops = (where: 'top' | 'foot') =>
    // A detour has no lessons either side of it. Its one way on is back to the lesson it was taken from.
    lesson.detour ? (
      back && (
        <nav className="lesson-hops" data-where={where} aria-label="Back to your lesson">
          <a href={back}>
            <span aria-hidden="true">&larr;</span> Back to your lesson
          </a>
        </nav>
      )
    ) : lesson.previousLessonId || lesson.nextLessonId ? (
      <nav className="lesson-hops" data-where={where} aria-label={where === 'top' ? 'Other lessons in this course' : 'Other lessons in this course, again'}>
        {lesson.previousLessonId ? (
          <a href={`/learn/?lesson=${lesson.previousLessonId}`} aria-label={`Back to lesson ${lesson.position}`}>
            <span aria-hidden="true">&larr;</span> {where === 'top' ? 'Back' : `Lesson ${lesson.position}`}
          </a>
        ) : (
          // At the foot an empty place keeps "on" at the right. At the top they sit together at the right anyway.
          where === 'foot' && <span />
        )}
        {lesson.nextLessonId && (
          <a href={`/learn/?lesson=${lesson.nextLessonId}`} aria-label={`On to lesson ${lesson.position + 2}`}>
            {where === 'top' ? 'Next' : `Lesson ${lesson.position + 2}`} <span aria-hidden="true">&rarr;</span>
          </a>
        )}
      </nav>
    ) : null;

  const heading = (
    <>
    <header className="stack page-head" style={{ '--gap': '0.4rem' } as React.CSSProperties}>
      {/* Two short lines, each with one thing at each end: the course and the timer, then which lesson this is and the
          way to the ones either side. Kept apart like this they read at a glance on a narrow screen. */}
      <div className="head-row">
        {lesson.detour ? (
          <p className="note">A quick detour</p>
        ) : (
          <p className="note">
            <a href={`/course/?id=${lesson.courseId}`}>{lesson.courseTitle}</a>
          </p>
        )}
        {lesson.status === 'ready' && <SittingTimer />}
        {/* Any words of the lesson can be marked and asked about. It draws nothing until some are. */}
        {lesson.status === 'ready' && <Lookup lessonId={lesson.id} />}
      </div>
      {(!lesson.detour || back) && (
        <div className="head-row">
          {!lesson.detour && (
            <p className="note together">
              Lesson {lesson.position + 1} of {lesson.lessonsTotal}
            </p>
          )}
          {hops('top')}
        </div>
      )}
      <h1 style={{ fontSize: 'clamp(1.5rem, 5vw, 2rem)' }}>{lesson.title}</h1>
      {/* A course starts with nothing asked. How it was written is said here, on its first lesson, with a way to change it. */}
      {!lesson.completed && <WrittenLine lesson={lesson} />}
      {lesson.scope && lesson.status === 'ready' && !lesson.completed && <p className="scope-note">{lesson.scope}</p>}
      {/* A lesson being read again: said so, with the ways to have another go at it. */}
      {lesson.completed && lesson.status === 'ready' && !done && (
        <div className="again-line">
          <span>You have finished this one.</span>
          {again}
        </div>
      )}
      {notice && !done && <p className="said">{notice}</p>}
    </header>
    </>
  );

  if (lesson.status === 'failed') {
    return (
      <main className="wrap stack">
        {heading}
        <section className="sheet stack">
          <h2>This lesson did not get written</h2>
          <p>The model that writes lessons did not answer. Nothing you have done is lost.</p>
          {lesson.failure && (
            <p className="note" style={{ overflowWrap: 'anywhere' }}>
              <strong>Why (only you see this):</strong> {lesson.failure}
            </p>
          )}
          <div>
            <button className="button" type="button" onClick={() => { setLesson({ ...lesson, status: 'writing' }); void load(true); }}>
              Write it again
            </button>
          </div>
        </section>
      </main>
    );
  }

  if (lesson.status !== 'ready') {
    return (
      <main className="wrap stack">
        {heading}
        {waitingCard}
      </main>
    );
  }

  if (done) {
    return (
      <main className="wrap stack">
        {heading}
        <section className="sheet stack unroll" ref={sheet} tabIndex={-1} style={{ '--gap': '1.25rem' } as React.CSSProperties}>
          <img className="segment-art done-art" src={artFor('done', lesson.position)} width={440} height={440} alt="" />
          <h2>{done.courseFinished ? 'That was the last sheet on the roll' : LESSON_DONE}</h2>
          {/* A lesson finished unmarked has no score to show, and says of its questions only what was tried. */}
          {!done.unscored && <p className="score">{done.score}%</p>}
          <dl className="facts">
            {(!done.unscored || done.total > 0) && (
              <div>
                <dt>{done.unscored ? 'Right, of the ones you tried' : 'Questions right'}</dt>
                <dd>
                  {done.correct} of {done.total}
                </dd>
              </div>
            )}
            <div>
              <dt>XP earned</dt>
              <dd>+{done.xp}</dd>
            </div>
            <div>
              <dt>Streak</dt>
              <dd>
                {done.streak} {done.streak === 1 ? 'day' : 'days'}
              </dd>
            </div>
          </dl>
          {done.badges.map((badge) => (
            <p key={badge.slug} className="said new-badge" data-tone="good">
              <img src={`/badges/${badge.slug}.webp`} width={256} height={256} alt="" />
              <span>
                <strong>New badge: {badge.name}.</strong> {badge.description}
              </span>
            </p>
          ))}
          <p className="note">
            {done.unscored && done.total === 0
              ? 'Read and done. Nothing was marked, so nothing from this one goes to Review.'
              : done.unscored
                ? 'The ones you answered will come back in Review. The ones you skipped will not.'
                : 'The questions you answered will come back in Review, spaced out so they stick.'}
          </p>
          {/* For a lesson that did not all go in: read it once more now, put it by for another day, or have it told another way. */}
          <div className="again-box">
            <b>Want another go at this one?</b>
            <div className="again">
              <button type="button" className="textlink" onClick={readAgain}>
                Read it again
              </button>
              <button type="button" className="textlink" onClick={comeBack} disabled={lesson.listed}>
                {lesson.listed ? 'On your list \u2713' : 'Come back to it later'}
              </button>
              {!lesson.retold && (
                <button type="button" className="textlink" onClick={anotherWay}>
                  Try a different explanation
                </button>
              )}
            </div>
            {notice && <p className="note">{notice}</p>}
          </div>
          <LessonFeedbackBox lessonId={lesson.id} before={lesson.feedback} admin={me?.admin === true} />
          {/* Carrying on is on the right, where "Next" has been all lesson. Where the two do not fit on a line it goes on top. */}
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap-reverse' }}>
            {lesson.detour ? (
              // The detour is done: the one thing to do next is go back to what was being read.
              <a className="button" href={back ?? '/dashboard/'}>
                {back ? 'Back to your lesson' : 'Back to your courses'}
              </a>
            ) : done.nextLessonId ? (
              <>
                <a className="button quiet" href="/dashboard/">
                  That is enough for now
                </a>
                <a className="button" href={`/learn/?lesson=${done.nextLessonId}`}>
                  Read the next lesson
                </a>
              </>
            ) : (
              <a className="button" href="/dashboard/">
                Start another course
              </a>
            )}
          </div>
        </section>
        {done.courseFinished && next && next.topics.length > 0 && (
          // Somewhere to go from here without thinking of a topic and typing it. Picking one asks the two questions and starts it.
          <section className="sheet stack unroll" style={{ '--gap': '0.9rem' } as React.CSSProperties}>
            <h2 className="card-title">Where to next?</h2>
            <p>These carry on from what you just finished.</p>
            <div className="ideas">
              <ul aria-label="Topics that follow this course">
                {next.topics.map((topic) => (
                  <li key={topic}>
                    <button type="button" className="idea" onClick={() => setPicked((was) => ({ topic, turn: (was?.turn ?? 0) + 1 }))}>
                      {topic}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
            <StartCourse me={me} refresh={refresh} picked={picked} bare />
          </section>
        )}
      </main>
    );
  }

  if (lesson.format === 'chapter') {
    // Read straight through: every part on the one sheet, in order, and everything asked about it at the end.
    const reading = lesson.segments.filter((entry) => entry.questions.length === 0);
    const asking = lesson.segments.filter((entry) => entry.questions.length > 0);
    const allAnswered = asking.every((entry) => entry.questions.every((question) => results[question.id]));
    const first = reading[0];
    return (
      <main className="wrap stack">
        {heading}
        <article className="sheet chapter" ref={sheet} tabIndex={-1} style={{ outline: 'none' }}>
          <p className="chapter-time">About {lesson.estMinutes} minutes of reading, then {asking.reduce((count, entry) => count + entry.questions.length, 0)} questions</p>
          {reading.map((entry, index) => (
            <section key={entry.id} className="chapter-part" data-kind={entry.kind}>
              {index === 0 && <Art scene={lesson.scene} src={artFor('mechanism', lesson.position)} />}
              {entry.kind === 'apply' && <p className="wonder">Worked example</p>}
              <h2 className="segment-title">{entry.title}</h2>
              <Markdown>{entry.body}</Markdown>
            </section>
          ))}
          <section className="chapter-questions stack" style={{ '--gap': '1.6rem' } as React.CSSProperties}>
            <h2>Questions</h2>
            {asking.flatMap((entry) =>
              entry.questions.map((question) => (
                <Question
                  key={question.id}
                  question={question}
                  scored={entry.scored}
                  result={results[question.id] ?? null}
                  onAnswer={(given) => answer(question.id, given)}
                  onAppeal={(appealId) => appeal(question.id, appealId)}
                />
              )),
            )}
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <button className="button" type="button" disabled={!allAnswered || finishing} onClick={() => finish()}>
                {finishing ? <i className="waiting" /> : null}
                {lesson.completed ? 'See my score' : 'Finish the lesson'}
              </button>
              {!allAnswered && <span className="note">Answer them to finish.</span>}
              {!allAnswered && (
                <span className="skip">
                  <button className="textlink note" type="button" disabled={finishing} onClick={() => finish(true)}>
                    Skip the questions
                  </button>
                  <small>{SKIP_COSTS}</small>
                </span>
              )}
            </div>
          </section>
        </article>
        {first &&
          mayAsk &&
          (tutor ? (
            <section className="sheet unroll">
              <TutorPanel key={first.id} segmentId={first.id} free={freeTutor} />
            </section>
          ) : (
            <button type="button" className="tutor-ask slip" onClick={() => setTutor(true)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="3.6" />
                <path d="M5.7 5.7l3.7 3.7M14.6 14.6l3.7 3.7M18.3 5.7l-3.7 3.7M9.4 14.6l-3.7 3.7" />
              </svg>
              <span>{CHAPTER_TUTOR_INVITE}</span>
            </button>
          ))}
        {hops('foot')}
      </main>
    );
  }

  const segment = lesson.segments[at];
  if (!segment) return null;
  const last = at === lesson.segments.length - 1;
  const answered = segment.questions.every((question) => results[question.id]);
  // The puzzle a lesson opens with: something to turn over, with nothing to answer.
  // A part whose text is only its question over again: the question is shown once.
  const repeated = segment.questions.some((question) => sameWords(question.prompt, segment.body));

  async function answer(questionId: string, given: Given) {
    const result = await api.post<AnswerResult>('/api/answers', { questionId, ...given });
    setResults((current) => ({ ...current, [questionId]: result }));
  }

  async function appeal(questionId: string, appealId: string) {
    const result = await api.post<AnswerResult>('/api/appeals', { id: appealId });
    setResults((current) => ({ ...current, [questionId]: result }));
  }

  /** Finishes the lesson. With `skip`, it is finished with questions left unanswered: nothing is marked, and nothing of them goes to Review. */
  async function finish(skip = false) {
    setFinishing(true);
    try {
      // A question passed over earlier in the lesson is as skipped as one passed over at its end.
      const passed = lesson!.segments.some((part) => part.questions.some((question) => !results[question.id]));
      const completion = await api.post<LessonCompletion>(`/api/lessons/${lesson!.id}/complete`, skip || passed ? { skip: true } : undefined);
      setDone(completion);
      if (completion.courseFinished) setCourseDone(lesson!.courseId);
      // The dashboard, the list of courses and the progress page all just changed: have them ready. So did what
      // the dashboard offers to study next, when a course was finished.
      freshen('/api/courses');
      freshen('/api/progress');
      if (completion.courseFinished) freshen('/api/suggestions');
      // The last lesson of a course, finished just now and not before.
      if (completion.courseFinished && !lesson!.completed) confetti();
      // It is finished now, so going through it again is a second reading and says so.
      setLesson((was) => (was ? { ...was, completed: true } : was));
      void refresh();
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setFinishing(false);
    }
  }

  return (
    <main className="wrap stack">
      {heading}
      <div className="squares" role="img" aria-label={`Part ${at + 1} of ${lesson.segments.length}`}>
        {lesson.segments.map((entry, index) => (
          <i key={entry.id} data-state={index < at ? 'done' : index === at ? 'here' : undefined} />
        ))}
      </div>
      {at === 0 && lesson.pacingReason && <p className="said">{lesson.pacingReason}</p>}
      <section key={segment.id} className="sheet stack unroll" ref={sheet} tabIndex={-1} style={{ '--gap': '1.4rem', outline: 'none' } as React.CSSProperties}>
        {/* A lesson opens with the Professor at something to do with it, where he has been drawn at such a thing. Every sheet after has him as that sheet's moment has always had him. */}
        <Art scene={at === 0 ? lesson.scene : null} src={artFor(segment.kind, lesson.position)} />
        <h2 className="segment-title">{segment.title}</h2>
        {segment.body && !repeated && <Markdown>{segment.body}</Markdown>}
        {segment.questions.map((question) => (
          <Question
            key={question.id}
            question={question}
            scored={segment.scored}
            result={results[question.id] ?? null}
            onAnswer={(given) => answer(question.id, given)}
            onAppeal={(appealId) => appeal(question.id, appealId)}
          />
        ))}
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {at > 0 && (
            <button className="button quiet" type="button" onClick={() => setAt(at - 1)}>
              Back
            </button>
          )}
          {last ? (
            <button className="button" type="button" disabled={!answered || finishing} onClick={() => finish()}>
              {finishing ? <i className="waiting" /> : null}
              {lesson.completed ? 'See my score' : 'Finish the lesson'}
            </button>
          ) : (
            <button className="button" type="button" disabled={!answered} onClick={() => setAt(at + 1)}>
              Next
            </button>
          )}
          {!answered && <span className="note">Answer to carry on.</span>}
          {/* Or not: a reader who wants the reading alone carries on without, and at the end the lesson is finished unmarked. */}
          {!answered && (
            <span className="skip">
              <button className="textlink note" type="button" disabled={finishing} onClick={() => (last ? finish(true) : setAt(at + 1))}>
                {last ? 'Skip the questions' : 'Skip this one'}
              </button>
              <small>{SKIP_COSTS}</small>
            </span>
          )}
        </div>
      </section>
      {segment.body &&
        (mayAsk ? (
          tutor ? (
            <section className="sheet unroll">
              <TutorPanel key={segment.id} segmentId={segment.id} free={freeTutor} />
            </section>
          ) : (
            // Said in words under every part, and in words that fit the part: what is offered after a surprise is not what is offered after an explanation.
            <button type="button" className="tutor-ask slip" onClick={() => setTutor(true)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <circle cx="12" cy="12" r="3.6" />
                <path d="M5.7 5.7l3.7 3.7M14.6 14.6l3.7 3.7M18.3 5.7l-3.7 3.7M9.4 14.6l-3.7 3.7" />
              </svg>
              <span>{tutorInvite(segment.kind, segment.questions.some((question) => results[question.id]?.correct === false))}</span>
            </button>
          )
        ) : // Nothing where the tutor is kept for Pro alone (no free questions are set): a line about it under every part read as an advert.
        null)}
      {hops('foot')}
    </main>
  );
}
