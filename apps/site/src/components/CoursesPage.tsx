import type { CourseSummary } from '@pooplessons/lessons';
import { useKept } from '../client/kept';
import type { Account } from '../client/useMe';
import { StartCourse } from './StartCourse';

/** Every course somebody has, under way and finished, and the box to start another. */
export function CoursesPage(account: Account) {
  const { me } = account;
  // What was listed last time shows at once; the fresh list replaces it when it arrives.
  const { data, error } = useKept<{ courses: CourseSummary[] }>('/api/courses');
  const courses = data?.courses ?? (error ? [] : null);

  if (!me) return null;
  const none = courses !== null && courses.length === 0;

  return (
    <main className="wrap-wide stack" style={{ '--gap': '1.75rem' } as React.CSSProperties}>
      <header className="page-head">
        <h1>Courses</h1>
        <p>
          {none
            ? 'Nothing here yet. Name a topic and your first lesson is a few seconds away.'
            : me.courseLimit !== null
              ? `${me.coursesUnderWay} of ${me.courseLimit} free courses under way.`
              : 'Everything you have started, and everything you have finished.'}
        </p>
      </header>

      {!none && (
        <section className="sheet stack" style={{ '--gap': '0.9rem' } as React.CSSProperties} aria-busy={courses === null}>
          <h2 className="card-title">
            <svg viewBox="0 0 32 32" aria-hidden="true">
              <path d="M4 10 16 5l12 5-12 5z" fill="var(--color-yellow)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M4 16l12 5 12-5M4 22l12 5 12-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            </svg>
            Your courses
          </h2>
          <ul className="course-rows long">
            {(courses ?? []).map((course) => (
              <li key={course.id}>
                <a href={course.nextLessonId ? `/learn/?lesson=${course.nextLessonId}` : `/course/?id=${course.id}`}>
                  <img className="row-cover" src={`/professor/subject/${course.subject}.webp`} width={440} height={440} alt="" loading="lazy" />
                  <span>
                    <b>{course.title}</b>
                    <small>
                      {course.nextLessonId ? (
                        <>
                          Lesson {course.lessonsCompleted + 1} of {course.lessonsTotal}
                          {course.nextLessonTitle && <> &middot; {course.nextLessonTitle}</>}
                        </>
                      ) : (
                        <>Finished, all {course.lessonsTotal} lessons</>
                      )}
                    </small>
                  </span>
                  <span className="gauge" role="img" aria-label={`${course.progressPct}% complete`}>
                    <i style={{ width: `${Math.max(course.progressPct, 4)}%` }} />
                  </span>
                  <span className="chevron" aria-hidden="true">
                    &rsaquo;
                  </span>
                </a>
                <a className="row-more note" href={`/course/?id=${course.id}`}>
                  All lessons
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="sheet stack" style={{ '--gap': '1rem' } as React.CSSProperties}>
        <h2 className="card-title">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M16 4a9 9 0 0 0-5 16.5V23h10v-2.5A9 9 0 0 0 16 4z" fill="var(--color-yellow)" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            <path d="M12.5 27h7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
          </svg>
          {none ? 'What do you want to learn?' : 'Curious about something else?'}
        </h2>
        <StartCourse {...account} />
      </section>
    </main>
  );
}
