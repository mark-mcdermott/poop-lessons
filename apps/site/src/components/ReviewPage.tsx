import type { ReviewQueue, ReviewResult } from '@pooplessons/lessons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, said } from '../client/api';
import { keep, kept, take } from '../client/kept';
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

const PATH = '/api/review';

/** Questions from finished lessons, coming back one at a time when they are due. */
export function ReviewPage({ me, refresh }: Account) {
  const [queue, setQueue] = useState<ReviewQueue | null>(null);
  const [at, setAt] = useState(0);
  const [result, setResult] = useState<ReviewResult | null>(null);
  const [right, setRight] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // The queue as the site has it now: asked for on every visit, and waited on before any answer is sent.
  const sure = useRef<Promise<ReviewQueue> | null>(null);
  // Whether anything has been answered this visit. Once it has, the queue on the page is not swapped under it.
  const begun = useRef(false);

  const load = useCallback(() => {
    begun.current = false;
    setAt(0);
    setResult(null);
    // The page before this one may have fetched the queue already; if so, and it is recent, there is no wait.
    const ahead = take<ReviewQueue>(PATH);
    if (ahead) {
      keep(PATH, ahead);
      sure.current = Promise.resolve(ahead);
      setQueue(ahead);
      return;
    }
    // Otherwise the queue as it was last seen goes up at once, so the first question can be read while the site
    // is asked. It is only a first guess: an old copy can hold a question already answered somewhere else, so
    // nothing is sent on its word (see `answer`), and the true queue takes its place when it comes.
    const last = kept<ReviewQueue>(PATH);
    if (last && last.due.length > 0) setQueue(last);
    else setQueue(null);
    const asked = api.get<ReviewQueue>(PATH);
    sure.current = asked;
    asked
      .then((answer) => {
        keep(PATH, answer);
        if (sure.current === asked && !begun.current) setQueue(answer);
      })
      .catch((thrown) => {
        if (sure.current === asked) setError(said(thrown));
      });
  }, []);

  // Asked once somebody is known to be signed in, and not again each time the masthead's numbers are refreshed.
  const signedIn = Boolean(me);
  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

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
    // The question on the page may be from an old copy of the queue. Marking one that is no longer due would
    // count it twice, so the true queue is waited for, and the answer sent only if the question is still in it.
    const now = await sure.current;
    if (now && !now.due.some((card) => card.cardId === item.cardId)) {
      setQueue(now);
      setAt(0);
      return;
    }
    begun.current = true;
    const marked = await api.post<ReviewResult>(PATH, { cardId: item.cardId, ...given });
    setResult(marked);
    if (marked.correct) setRight((count) => count + 1);
    // What is kept for next time is the queue without the ones done, so a visit cut short does not show them again.
    keep(PATH, { ...queue!, due: queue!.due.slice(at + 1) });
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
