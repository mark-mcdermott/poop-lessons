import type { CourseSummary, ListEntry, Progress, Suggestion } from '@pooplessons/lessons';
import { useEffect, useState } from 'react';
import { api, said } from '../client/api';
import { useKept } from '../client/kept';
import { useQuery, type Account } from '../client/useMe';
import { GuestOfferCard } from './GuestOfferCard';
import { StartCourse } from './StartCourse';

/** How far through a course somebody is, as a bar. */
function Bar({ pct }: { pct: number }) {
  return (
    <span className="gauge" role="img" aria-label={`${pct}% complete`}>
      <i style={{ width: `${Math.max(pct, 4)}%` }} />
    </span>
  );
}

function regular(days: number): string {
  return days === 0 ? 'No streak yet' : `${days} ${days === 1 ? 'day' : 'days'} regular`;
}

/**
 * Where somebody logged in lands: a welcome, the one thing to do next, and
 * then the rest at a glance. Their other courses, a few numbers, a box to
 * start something new, and any review that is due.
 */
export function DashboardPage(account: Account) {
  const { me, refresh } = account;
  // What was listed last time shows at once; the fresh list replaces it when it arrives.
  const { data, error } = useKept<{ courses: CourseSummary[] }>('/api/courses');
  const { data: progress } = useKept<Progress>('/api/progress');
  // Topics to try, so the box a topic goes in is not a blank page. What was offered last time shows at once.
  const { data: ideas } = useKept<{ suggestions: Suggestion[] }>('/api/suggestions');
  const [picked, setPicked] = useState<{ topic: string; turn: number }>();
  // What has been put by for later. The page keeps its own copy, so a thing taken off or put on shows at once.
  const { data: listed } = useKept<{ list: ListEntry[] }>('/api/list');
  const [list, setList] = useState<ListEntry[] | null>(null);
  const [allListed, setAllListed] = useState(false);
  const [listTrouble, setListTrouble] = useState<string | null>(null);
  useEffect(() => {
    if (listed) setList(listed.list);
  }, [listed]);

  async function relist() {
    const { list: now } = await api.get<{ list: ListEntry[] }>('/api/list');
    setList(now);
    try {
      window.localStorage.setItem('pooplessons.kept:/api/list', JSON.stringify({ list: now }));
    } catch {
      // Not kept: the page asks again next time anyway.
    }
  }

  async function keepTopic(topic: string) {
    setListTrouble(null);
    try {
      await api.post('/api/list', { topic });
      await relist();
    } catch (thrown) {
      setListTrouble(said(thrown));
      throw thrown;
    }
  }

  async function drop(entry: ListEntry) {
    setList((was) => was?.filter((each) => each.id !== entry.id) ?? null);
    try {
      await api.remove(`/api/list/${entry.id}`);
    } finally {
      await relist().catch(() => undefined);
    }
  }
  // Back from a link that kept a guest's progress: said once, at the top.
  const kept = useQuery('kept') !== null;
  const courses = data?.courses ?? (error ? [] : null);

  if (!me) return null;
  const current = courses?.find((course) => course.nextLessonId) ?? null;
  const others = courses?.filter((course) => course !== current && course.nextLessonId) ?? [];
  const fresh = courses !== null && courses.length === 0;
  // The numbers at a glance. In somebody's first days one that is still nought is left out, not shown as a nought.
  const stats = [
    { value: courses?.length, one: 'Course', many: 'Courses' },
    { value: progress?.lessonsCompleted, one: 'Lesson', many: 'Lessons' },
    { value: me.streak, one: 'Day regular', many: 'Days regular' },
  ].filter(({ value }) => !(me.settling && value === 0));

  return (
    <main className="wrap-wide stack" style={{ '--gap': '1.75rem' } as React.CSSProperties}>
      {kept && !me.guest && (
        <p className="said" data-tone="good" role="status">
          Your progress is kept. You can get back to it from anywhere with a link to your email.
        </p>
      )}
      {/* Logged in from a browser that had been learning as a guest: asked, and nothing brought over unless they say so. */}
      <GuestOfferCard me={me} refresh={refresh} />
      {me.guest && (
        // A guest's progress lives in this browser until it is kept under an address. Said plainly, once, where they land.
        <p className="said" role="note">
          You are learning as a guest, so what you do is kept in this browser only. <a href="/login/?keep=1">Keep my progress</a>
        </p>
      )}
      <header className="welcome">
        <div>
          <h1>{fresh ? 'Welcome.' : 'Welcome back.'}</h1>
          <p>{fresh ? 'Ready for a first productive sitting?' : 'Ready for another productive sitting?'}</p>
        </div>
        {/* Somebody in their first days with no streak is not told they have none. */}
        {(me.streak > 0 || !me.settling) && (
          <a className="lock" data-done={me.doneToday} href="/progress/" title={me.doneToday ? 'Done for today' : 'Nothing finished yet today'}>
            {regular(me.streak)}
          </a>
        )}
      </header>

      {current ? (
        <section className="sheet next-up">
          <img src={`/professor/subject/${current.subject}.webp`} width={440} height={440} alt="" />
          <div className="stack" style={{ '--gap': '0.6rem' } as React.CSSProperties}>
            <p className="eyebrow">Pick up where you left off</p>
            <h2>{current.title}</h2>
            <p className="next-lesson">
              Lesson {current.lessonsCompleted + 1}
              {current.nextLessonTitle && <> &middot; {current.nextLessonTitle}</>}
            </p>
            <p className="with-bar">
              <Bar pct={current.progressPct} />
              <span>{current.progressPct}% complete</span>
            </p>
            <div>
              <a className="button go" href={`/learn/?lesson=${current.nextLessonId}`}>
                Continue learning &rarr;
              </a>
            </div>
          </div>
        </section>
      ) : (
        <section className="sheet next-up" aria-busy={courses === null}>
          <img src="/brand/professor-poo.webp?v=2" width={725} height={900} alt="" />
          {courses !== null && (
            <div className="stack" style={{ '--gap': '0.6rem' } as React.CSSProperties}>
              <p className="eyebrow">{fresh ? 'Start here' : 'All caught up'}</p>
              <h2>{fresh ? 'What do you want to learn?' : 'Everything you started is finished.'}</h2>
              <p className="next-lesson">Name a topic in the box below and your first lesson is a few seconds away.</p>
            </div>
          )}
        </section>
      )}

      {/* A tile with nothing to say is left out: other courses on the go when there are none, and numbers that are
          all still nought for somebody in their first days. */}
      <div className="two-up" data-alone={others.length === 0 || stats.length === 0} hidden={others.length === 0 && stats.length === 0}>
        {others.length > 0 && (
        <section className="sheet stack" style={{ '--gap': '0.9rem' } as React.CSSProperties}>
          <h2 className="card-title">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path d="M4 10 16 5l12 5-12 5z" fill="var(--color-yellow)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M4 16l12 5 12-5M4 22l12 5 12-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
            Your courses
          </h2>
            <ul className="course-rows">
              {others.slice(0, 3).map((course) => (
                <li key={course.id}>
                  <a href={`/learn/?lesson=${course.nextLessonId}`}>
                    <img className="row-cover" src={`/professor/subject/${course.subject}.webp`} width={440} height={440} alt="" loading="lazy" />
                    <span>
                      <b>{course.title}</b>
                      <small>
                        Lesson {course.lessonsCompleted + 1} of {course.lessonsTotal}
                      </small>
                    </span>
                    <Bar pct={course.progressPct} />
                    <span className="chevron" aria-hidden="true">
                      &rsaquo;
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          <p className="note">
            <a href="/courses/">All your courses</a>
          </p>
        </section>
        )}

        {stats.length > 0 && (
        <section className="sheet stack" style={{ '--gap': '0.9rem' } as React.CSSProperties}>
          <h2 className="card-title">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path d="M10 5h12v8a6 6 0 0 1-12 0z" fill="var(--color-yellow)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M10 8H5c0 5 2 7 5 7M22 8h5c0 5-2 7-5 7M16 19v5M11 27h10" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Quick stats
          </h2>
          <a className="stats" href="/progress/">
            {stats.map(({ value, one, many }) => (
              <span key={many}>
                <b>{value ?? '\u2013'}</b>
                {value === 1 ? one : many}
              </span>
            ))}
          </a>
        </section>
        )}
      </div>

      {/* What was put by for another day: topics met in a lesson or thought of in passing, and lessons to go through again. Left out when there is nothing on it. */}
      {list && list.length > 0 && (
        <section className="sheet stack" style={{ '--gap': '0.9rem' } as React.CSSProperties}>
          <h2 className="card-title">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path d="M9 4h14v24l-7-5.5L9 28z" fill="var(--color-yellow)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            </svg>
            On your list
          </h2>
          <ul className="list-rows">
            {(allListed ? list : list.slice(0, 5)).map((entry) => (
              <li key={entry.id}>
                {entry.lesson ? (
                  <a className="list-go" href={`/learn/?lesson=${entry.lesson.id}&again=1`}>
                    <b>{entry.lesson.title}</b>
                    <small>A lesson to go through again &middot; {entry.lesson.courseTitle}</small>
                  </a>
                ) : (
                  // It goes in the box and is started, as a suggestion is.
                  <button type="button" className="list-go" onClick={() => setPicked((was) => ({ topic: entry.topic ?? '', turn: (was?.turn ?? 0) + 1 }))}>
                    <b>{entry.topic}</b>
                    <small>{entry.note ?? 'A topic to start a course on'}</small>
                  </button>
                )}
                <button type="button" className="list-drop" aria-label={`Take "${entry.lesson?.title ?? entry.topic}" off your list`} title="Take it off the list" onClick={() => void drop(entry)}>
                  <svg viewBox="0 0 20 20" aria-hidden="true">
                    <path d="M5 5l10 10M15 5L5 15" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
          {list.length > 5 && (
            <p className="note">
              <button type="button" className="textlink" onClick={() => setAllListed(!allListed)}>
                {allListed ? 'Show fewer' : `Show all ${list.length}`}
              </button>
            </p>
          )}
        </section>
      )}

      <section className="sheet stack" style={{ '--gap': '1rem' } as React.CSSProperties}>
        <h2 className="card-title">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M16 4a9 9 0 0 0-5 16.5V23h10v-2.5A9 9 0 0 0 16 4z" fill="var(--color-yellow)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            <path d="M12.5 27h7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          {fresh ? 'Curious about something?' : 'Curious about something else?'}
        </h2>
        <StartCourse {...account} picked={picked} onLater={keepTopic} />
        {listTrouble && <p className="note">{listTrouble}</p>}
        {ideas && ideas.suggestions.length > 0 && (
          <div className="ideas">
            <p className="note" id="ideas-label">
              {fresh ? 'Or try one of these:' : 'Or pick up one of these:'}
            </p>
            <ul aria-labelledby="ideas-label">
              {ideas.suggestions.map(({ topic, kind }) => (
                <li key={topic}>
                  {/* It goes in the box and on to the question, as the front page's do. One from nowhere near what has been studied is marked with a little star. */}
                  <button type="button" className="idea" data-kind={kind} title={kind === 'wildcard' ? 'Something different' : undefined} onClick={() => setPicked((was) => ({ topic, turn: (was?.turn ?? 0) + 1 }))}>
                    {kind === 'wildcard' && (
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 2.5l2.2 6.3 6.3 2.2-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-2.2z" fill="var(--color-yellow)" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
                      </svg>
                    )}
                    {topic}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section className="keep-fresh">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          {/* A disc of a deeper green than the page, so the tick stands on something and is not a bare outline on the mint. */}
          <circle cx="16" cy="16" r="12" fill="var(--color-fresh)" stroke="currentColor" strokeWidth="2" />
          <path d="M10.5 16.5l4 4 7-8.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <p>
          <b>Keep it fresh.</b>
          {me.reviewsDue > 0
            ? `You have ${me.reviewsDue} ${me.reviewsDue === 1 ? 'question' : 'questions'} ready to review.`
            : 'Nothing to review right now. Questions come back when it is time.'}
        </p>
        {me.reviewsDue > 0 && <a href="/review/">Review &rarr;</a>}
      </section>
    </main>
  );
}
