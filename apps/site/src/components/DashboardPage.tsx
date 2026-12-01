import type { CourseSummary } from '@pooplessons/lessons';
import { useEffect, useState } from 'react';
import { api } from '../client/api';
import type { Account } from '../client/useMe';
import { Continue, ReviewDue } from './CourseBits';

/**
 * Where somebody logged in lands: the one thing to do next. The course on
 * the go, any review that is due, a glance at how it is going, and a way to
 * start something new. The full list of courses is on its own page.
 */
export function DashboardPage({ me }: Account) {
  const [courses, setCourses] = useState<CourseSummary[] | null>(null);

  useEffect(() => {
    api
      .get<{ courses: CourseSummary[] }>('/api/courses')
      .then((answer) => setCourses(answer.courses))
      .catch(() => setCourses([]));
  }, []);

  if (!me) return null;
  const current = courses?.find((course) => course.nextLessonId) ?? null;
  const first = me.name.trim().split(/\s+/)[0];

  return (
    <main className="wrap stack" style={{ '--gap': '2rem' } as React.CSSProperties}>
      {!courses ? (
        <section className="sheet continue" aria-busy="true" />
      ) : current ? (
        <Continue course={current} />
      ) : (
        <section className="sheet stack continue" style={{ '--gap': '0.9rem' } as React.CSSProperties}>
          <p className="note">{courses.length > 0 ? 'Everything you started is finished' : `Hello${first ? `, ${first}` : ''}`}</p>
          <h1>{courses.length > 0 ? 'What next?' : 'What do you want to learn?'}</h1>
          <div>
            <a className="button go" href="/courses/?new=1">
              Start a course &rarr;
            </a>
          </div>
        </section>
      )}

      <ReviewDue me={me} />

      <a className="glance" href="/progress/">
        <span className="lock" data-done={me.doneToday}>
          {me.streak === 0 ? 'No streak yet' : `${me.streak} ${me.streak === 1 ? 'day' : 'days'} regular`}
        </span>
        <span>
          <strong>Level {me.level.level}</strong> <span className="note">{me.xp} XP</span>
        </span>
        <span className="note glance-more">See your progress &rarr;</span>
      </a>

      {current && (
        <div className="dash-ways">
          <a className="button" href="/courses/?new=1">
            Start a new course
          </a>
          <a className="button quiet" href="/courses/">
            All your courses
          </a>
        </div>
      )}
    </main>
  );
}
