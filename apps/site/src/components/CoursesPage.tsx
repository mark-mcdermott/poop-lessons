import type { CourseSummary } from '@pooplessons/lessons';
import { useEffect, useState } from 'react';
import { api } from '../client/api';
import type { Account } from '../client/useMe';
import { CourseRoll } from './CourseBits';
import { PENDING, StartCourse } from './StartCourse';

/** Every course somebody has, under way and finished, and the form to start another. */
export function CoursesPage(account: Account) {
  const { me } = account;
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);
  // The form is open when it was asked for, when a topic is already waiting, or when there is nothing else to show.
  const [adding, setAdding] = useState(() => new URLSearchParams(window.location.search).has('new') || window.localStorage.getItem(PENDING) !== null);

  useEffect(() => {
    api
      .get<{ courses: CourseSummary[] }>('/api/courses')
      .then((answer) => setCourses(answer.courses))
      .catch(() => setCourses([]));
  }, []);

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
