import type { Progress } from '@pooplessons/lessons';
import { useEffect, useState } from 'react';
import { api, said } from '../client/api';
import type { Account } from '../client/useMe';

/** What has been learned so far: level, streak, the last two weeks and the badges. */
export function ProgressPage({ me }: Account) {
  const [progress, setProgress] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    api
      .get<Progress>('/api/progress')
      .then(setProgress)
      .catch((thrown) => setError(said(thrown)));
  }, [me]);

  if (error) {
    return (
      <main className="wrap">
        <p className="sheet">{error}</p>
      </main>
    );
  }
  if (!progress) return <main className="wrap" aria-busy="true" />;

  const { level } = progress.me;
  const most = Math.max(1, ...progress.days.map((day) => day.lessons));
  const earned = progress.badges.filter((badge) => badge.status === 'earned').length;

  return (
    <main className="wrap stack" style={{ '--gap': '1.5rem' } as React.CSSProperties}>
      <div>
        <h1 className="page-title" style={{ fontSize: 'clamp(2rem, 7vw, 3rem)' }}>Progress</h1>
      </div>
      <section className="sheet stack" style={{ '--gap': '1.25rem' } as React.CSSProperties}>
        <div className="stack" style={{ '--gap': '0.5rem' } as React.CSSProperties}>
          <h2>Level {level.level}</h2>
          <div className="meter" role="img" aria-label={`${level.levelPct}% of the way to level ${level.level + 1}`}>
            <i style={{ width: `${level.levelPct}%` }} />
          </div>
          <p className="note">
            {progress.me.xp} XP. {level.xpToNext} more for level {level.level + 1}.
          </p>
        </div>
        <dl className="facts">
          <div>
            <dt>Streak</dt>
            <dd>
              {progress.me.streak} {progress.me.streak === 1 ? 'day' : 'days'}
            </dd>
          </div>
          <div>
            <dt>Longest streak</dt>
            <dd>
              {progress.me.bestStreak} {progress.me.bestStreak === 1 ? 'day' : 'days'}
            </dd>
          </div>
          <div>
            <dt>Lessons finished</dt>
            <dd>{progress.lessonsCompleted}</dd>
          </div>
          <div>
            <dt>Courses finished</dt>
            <dd>{progress.coursesCompleted}</dd>
          </div>
          <div>
            <dt>Answers right</dt>
            <dd>{progress.accuracyPct === null ? 'None yet' : `${progress.accuracyPct}%`}</dd>
          </div>
        </dl>
      </section>

      <section className="sheet stack">
        <h2>The last two weeks</h2>
        <div className="days" role="img" aria-label={`Lessons finished on each of the last 14 days: ${progress.days.map((day) => day.lessons).join(', ')}`}>
          {progress.days.map((day) => (
            <i key={day.day} data-on={day.lessons > 0} style={{ height: `${Math.max(8, (day.lessons / most) * 100)}%` }} title={`${day.day}: ${day.lessons}`} />
          ))}
        </div>
        <p className="note">One bar a day, today on the right. A tall bar is a day with more lessons.</p>
      </section>

      <section className="sheet stack">
        <h2>
          Badges, {earned} of {progress.badges.length}
        </h2>
        <ul className="badge-list">
          {progress.badges.map((badge) => (
            <li key={badge.slug} className="badge" data-status={badge.status}>
              <strong>{badge.name}</strong>
              {badge.description}
              {badge.status === 'earned' ? (
                <div className="note">Earned</div>
              ) : (
                <div className="note">
                  {badge.current} of {badge.target}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
