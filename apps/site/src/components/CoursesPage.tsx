import type { CourseSummary } from '@pooplessons/lessons';
import { useState } from 'react';
import { useKept } from '../client/kept';
import type { Account } from '../client/useMe';
import { CourseRoll } from './CourseBits';
import { PENDING, StartCourse } from './StartCourse';

/** Every course somebody has, under way and finished, and the form to start another. */
export function CoursesPage(account: Account) {
  const { me } = account;
  // What was listed last time shows at once; the fresh list replaces it when it arrives.
  const { data, error } = useKept<{ courses: CourseSummary[] }>('/api/courses');
  const courses = data?.courses ?? (error ? [] : null);
  // The form is open when it was asked for, when a topic is already waiting, or when there is nothing else to show.
  const [adding, setAdding] = useState(() => new URLSearchParams(window.location.search).has('new') || window.localStorage.getItem(PENDING) !== null);

  if (!me) return null;
  const none = courses !== null && courses.length === 0;

  return (
    <main className="wrap stack" style={{ '--gap': '2rem' } as React.CSSProperties}>
      <div className="title-row">
        <h1 className="page-title" style={{ fontSize: 'clamp(2rem, 7vw, 3rem)' }}>
          Courses
        </h1>
        {!adding && !none && (
          <button type="button" className="button" onClick={() => setAdding(true)}>
            Start a new course
          </button>
        )}
      </div>

      {(adding || none) && <StartCourse {...account} />}

      {courses && courses.length > 0 && <CourseRoll courses={courses} me={me} />}
      {!courses && <section className="sheet" aria-busy="true" style={{ minHeight: '10rem' }} />}
    </main>
  );
}
