import { sure } from './Sure';
import { DIFFICULTY_LABEL, type CourseView } from '@pooplessons/lessons';
import { useState } from 'react';
import { api, said } from '../client/api';
import { forgetKept, useKept } from '../client/kept';
import { useQuery, type Account } from '../client/useMe';

/** One course laid out as its roll: every lesson, which are done, and which is next. */
export function CoursePage({ me }: Account) {
  const id = useQuery('id');
  const { data, error: missing } = useKept<{ course: CourseView }>(me && id ? `/api/courses/${id}` : null);
  const course = data?.course ?? null;
  const [failed, setError] = useState<string | null>(null);
  const [removing, setRemoving] = useState(false);
  const error = failed ?? (missing && !course ? said(missing) : null);

  async function remove() {
    if (!course || !(await sure({ title: 'Remove this course?', body: `"${course.title}" and everything you have learned in it will be gone. This cannot be undone.`, yes: 'Remove it', danger: true }))) return;
    setRemoving(true);
    try {
      await api.remove(`/api/courses/${course.id}`);
      // The lists that had this course in them are out of date now.
      forgetKept();
      window.location.assign('/courses/');
    } catch (thrown) {
      setError(said(thrown));
      setRemoving(false);
    }
  }

  if (error || id === null) {
    return (
      <main className="wrap">
        <p className="sheet">{error ?? 'No course was named.'} <a className="textlink" href="/courses/">Back to your courses</a></p>
      </main>
    );
  }
  if (!course) return <main className="wrap" aria-busy="true" />;

  return (
    <main className="wrap stack" style={{ '--gap': '1.5rem' } as React.CSSProperties}>
      <header className="stack page-head with-cover">
        <img className="cover" src={`/professor/subject/${course.subject}.webp`} width={440} height={440} alt="" />
        <p className="note">Course &middot; started at "{DIFFICULTY_LABEL[course.difficulty]}"</p>
        <h1>{course.title}</h1>
        <p>{course.blurb}</p>
        {course.scope && <p className="scope-note">{course.scope}</p>}
        <p className="with-bar" style={{ maxWidth: '30rem' }}>
          <span className="gauge" role="img" aria-label={`${course.progressPct}% complete`}>
            <i style={{ width: `${Math.max(course.progressPct, 4)}%` }} />
          </span>
          <span>
            {course.lessonsCompleted} of {course.lessonsTotal} lessons done
          </span>
        </p>
      </header>
      <ol className="roll" style={{ listStyle: 'none', padding: 0 }}>
        {course.lessons.map((lesson) => {
          const next = lesson.id === course.nextLessonId;
          const inside = (
            <>
              <span className="n">{lesson.position + 1}</span>
              <h3>{lesson.title}</h3>
              {lesson.completed ? (
                <span className="tag" data-tone="good">
                  {lesson.score}%
                </span>
              ) : next ? (
                <span className="tag" data-tone="next">
                  Up next
                </span>
              ) : (
                <span className="tag">Not yet</span>
              )}
              <span />
              <span className="note">{lesson.aim}</span>
            </>
          );
          return (
            <li key={lesson.id}>
              {lesson.locked ? (
                <div className="outline-row" data-locked="true">
                  {inside}
                </div>
              ) : (
                <a className="outline-row" href={`/learn/?lesson=${lesson.id}`}>
                  {inside}
                </a>
              )}
            </li>
          );
        })}
      </ol>
      <p>
        <button type="button" className="textlink note" onClick={remove} disabled={removing}>
          Remove this course
        </button>
      </p>
    </main>
  );
}
