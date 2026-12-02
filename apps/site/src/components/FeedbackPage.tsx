import type { FeedbackReport } from '@pooplessons/lessons';
import { useEffect, useState } from 'react';
import { api, said } from '../client/api';
import type { Account } from '../client/useMe';

function when(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** Everything said about the lessons, for whoever runs the site. Anybody else finds nothing here. */
export function FeedbackPage({ me }: Account) {
  const [report, setReport] = useState<FeedbackReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!me) return;
    api
      .get<FeedbackReport>('/api/feedback')
      .then(setReport)
      .catch((thrown) => setError(said(thrown)));
  }, [me]);

  if (error) {
    return (
      <main className="wrap">
        <p className="sheet">{error}</p>
      </main>
    );
  }
  if (!report) return <main className="wrap" aria-busy="true" />;

  return (
    <main className="wrap stack">
      <header className="page-head">
        <h1 className="page-title">Lesson feedback</h1>
        <p className="note">What learners said at the end of a lesson, the latest first. Only you can see this page.</p>
      </header>
      <section className="sheet">
        <dl className="facts">
          <div>
            <dt>Thumbs up</dt>
            <dd>{report.thumbsUp}</dd>
          </div>
          <div>
            <dt>Thumbs down</dt>
            <dd>{report.thumbsDown}</dd>
          </div>
          <div>
            <dt>Your average mark</dt>
            <dd>{report.averageRating === null ? 'None yet' : `${report.averageRating} of 10`}</dd>
          </div>
        </dl>
      </section>
      <section className="sheet stack">
        <h2>What was said</h2>
        {report.entries.length === 0 ? (
          <p className="note">Nothing yet. It shows up here as soon as somebody finishes a lesson and says what they thought.</p>
        ) : (
          <ul className="feedback-list">
            {report.entries.map((entry) => (
              <li key={entry.id}>
                <div className="feedback-what">
                  {/* A lesson belongs to whoever it was written for: only your own can be opened from here. */}
                  {entry.fromAdmin ? (
                    <a href={`/learn/?lesson=${entry.lessonId}`}>
                      <strong>{entry.lessonTitle}</strong>
                    </a>
                  ) : (
                    <strong>{entry.lessonTitle}</strong>
                  )}
                  <span className="note">
                    {entry.courseTitle}, lesson {entry.position + 1} · {when(entry.updatedAt)}
                    {entry.fromAdmin ? ' · you' : ''}
                    {entry.model ? ` · ${entry.model}` : ''}
                    {entry.depth ? ` · ${entry.depth}` : ''}
                  </span>
                  {entry.comment && <p>{entry.comment}</p>}
                </div>
                <div className="feedback-marks">
                  {entry.rating !== null && <b>{entry.rating}/10</b>}
                  {entry.helpful !== null && <span data-helpful={entry.helpful}>{entry.helpful ? 'Thumbs up' : 'Thumbs down'}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
