import { DEPTH_LABEL, DEPTH_MEANS, DEPTHS, DIFFICULTIES, DIFFICULTY_LABEL, type Depth, type Difficulty } from '@pooplessons/lessons';
import { useEffect, useState } from 'react';
import { api, said } from '../client/api';
import type { Account } from '../client/useMe';
import { LEVEL_MEANS, Pick } from './StartCourse';

/**
 * How somebody's lessons are written. The plan, logging out and deleting the
 * account were here too once, and are on the Account page now: a link or a
 * return from Stripe that still comes here for them is passed along.
 */
export function SettingsPage({ me, refresh }: Account) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rewritten, setRewritten] = useState(false);

  const moved = window.location.hash === '#plan' || new URLSearchParams(window.location.search).has('checkout');
  useEffect(() => {
    if (moved) window.location.replace(`/account/${window.location.search}${window.location.hash}`);
  }, [moved]);

  if (!me || moved) return <main className="wrap" aria-busy="true" />;

  async function write(depth: Depth) {
    if (depth === me?.depth) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/preferences', { depth });
      await refresh();
      setRewritten(true);
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setBusy(false);
    }
  }

  /** Keeps how much of a new topic they usually know already: what a new course starts out pitched at. */
  async function pitch(knows: Difficulty) {
    if (knows === me?.knows) return;
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/preferences', { knows });
      await refresh();
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="wrap stack" style={{ '--gap': '1.5rem' } as React.CSSProperties}>
      <div>
        <h1 className="page-title" style={{ fontSize: 'clamp(2rem, 7vw, 3rem)' }}>Settings</h1>
      </div>

      <section className="sheet stack">
        <h2>How your lessons are written</h2>
        <div className="choices" role="radiogroup" aria-label="How your lessons are written">
          {DEPTHS.map((choice) => (
            <button key={choice} type="button" role="radio" className="choice" aria-checked={me.depth === choice} aria-pressed={me.depth === choice} disabled={busy} onClick={() => void write(choice)}>
              <b>{DEPTH_LABEL[choice]}</b>
              <span>{DEPTH_MEANS[choice]}</span>
            </button>
          ))}
        </div>
        <p className="note">
          {rewritten ? 'Done. Your next lesson in each course will be written this way.' : 'It applies to every lesson written from now on, in every course, and it is what a new course starts out set to. Lessons you have already started stay as they are.'}
        </p>
        {/* The other thing a course is started with. Nothing is asked when one is started: it takes what is said here. */}
        <Pick
          title="How much of a new topic do you usually know already?"
          choices={DIFFICULTIES}
          label={DIFFICULTY_LABEL}
          means={LEVEL_MEANS}
          value={me.knows}
          busy={busy}
          onPick={(knows) => void pitch(knows)}
        />
        <p className="note">A new course starts out pitched here. You can change either for one course on its first lesson.</p>
        {error && (
          <p className="said" data-tone="bad" role="alert">
            {error}
          </p>
        )}
      </section>
      <p className="note">
        Your plan, logging out and deleting your account are on <a href="/account/">Account</a>.
      </p>
    </main>
  );
}
