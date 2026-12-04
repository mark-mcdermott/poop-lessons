import type { ReviewQueue, ReviewResult } from '@pooplessons/lessons';
import { useCallback, useEffect, useState } from 'react';
import { api, said } from '../client/api';
import { take } from '../client/kept';
import type { Account } from '../client/useMe';
import { Question, type Given } from './Question';

/** When something comes back, in the words a person would use. */
function comesBack(days: number): string {
  if (days === 0) return 'It comes back in about ten minutes.';
  if (days === 1) return 'It comes back tomorrow.';
  return `It comes back in ${days} days.`;
}

function whenDue(iso: string): string {
  const minutes = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (minutes < 60) return `in about ${Math.max(1, minutes)} ${minutes === 1 ? 'minute' : 'minutes'}`;
  const hours = Math.round(minutes / 60);
  if (minutes < 60 * 24) return `in about ${hours === 1 ? 'an hour' : `${hours} hours`}`;
  const days = Math.round(minutes / (60 * 24));
  return days === 1 ? 'tomorrow' : `in ${days} days`;
}

/** Questions from finished lessons, coming back one at a time when they are due. */
export function ReviewPage({ me, refresh }: Account) {
  const [queue, setQueue] = useState<ReviewQueue | null>(null);
  const [at, setAt] = useState(0);
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [right, setRight] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    // The page before this one may have fetched the queue already; if so, and it is recent, there is no wait.
    const ahead = take<ReviewQueue>('/api/review');
    (ahead ? Promise.resolve(ahead) : api.get<ReviewQueue>('/api/review'))
      .then((answer) => {
        setQueue(answer);
        setAt(0);
        setResult(null);
      })
      .catch((thrown) => setError(said(thrown)));
  }, []);

  useEffect(() => {
    if (me) load();
  }, [me, load]);

  if (error) {
    return (
      <main className="wrap">
        <p className="sheet">{error}</p>
      </main>
    );
  }
  if (!queue) return <main className="wrap" aria-busy="true" />;

  const item = queue.due[at];

  async function answer(given: Given) {
    if (!item) return;
    const marked = await api.post<ReviewResult>('/api/review', { cardId: item.cardId, ...given });
    setResult(marked);
    if (marked.correct) setRight((count) => count + 1);
  }

  async function appeal(appealId: string) {
    const looked = await api.post<ReviewResult>('/api/appeals', { id: appealId });
    setResult(looked);
    if (looked.correct) setRight((count) => count + 1);
  }

  function next() {
    setResult(null);
    if (at + 1 < queue!.due.length) setAt(at + 1);
    else {
      void refresh();
      load();
    }
  }

  if (!item) {
    return (
      <main className="wrap stack">
        <section className="sheet stack">
          <h1 style={{ fontSize: 'clamp(2rem, 7vw, 3rem)' }}>{right > 0 ? (queue.held > 0 ? 'That will do for now' : 'All caught up') : queue.held > 0 ? 'Enough for now' : 'Nothing is due'}</h1>
          {right > 0 && <p>You got {right} right this time.</p>}
          {queue.total === 0 ? (
            <p>Questions you answer in lessons come back here, spaced out so they stick. Finish a lesson and the first ones will turn up tomorrow.</p>
          ) : queue.held > 0 ? (
            // More are due, and kept back so a review stays a short sitting.
            <p>
              {queue.held === 1 ? 'One more question is' : `${queue.held} more questions are`} waiting, and a review is a few at a time. {queue.nextDueAt ? `More come back ${whenDue(queue.nextDueAt)}.` : 'More come back within the hour.'}
            </p>
          ) : (
            <p>{queue.nextDueAt ? `The next question comes back ${whenDue(queue.nextDueAt)}.` : 'Every question is resting.'}</p>
          )}
          <div>
            <a className="button" href="/dashboard/">
              Back to your courses
            </a>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="wrap stack">
      <header className="stack page-head" style={{ '--gap': '0.4rem' } as React.CSSProperties}>
        <h1 style={{ fontSize: 'clamp(1.5rem, 5vw, 2rem)' }}>Review</h1>
        <p className="note">
          Question {at + 1} of {queue.due.length}, from "{item.lessonTitle}" in {item.courseTitle}
        </p>
      </header>
      <section key={item.cardId} className="sheet stack unroll" style={{ '--gap': '1.4rem' } as React.CSSProperties}>
        <Question question={item.question} scored result={result} onAnswer={answer} onAppeal={appeal} />
        {result && (
          <>
            <p className="note">{comesBack(result.intervalDays)}</p>
            <div>
              <button className="button" type="button" onClick={next}>
                {at + 1 < queue.due.length ? 'Next question' : 'Finish review'}
              </button>
            </div>
          </>
        )}
      </section>
    </main>
  );
}
