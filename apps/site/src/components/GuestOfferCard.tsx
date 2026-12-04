import { useState } from 'react';
import { api, said } from '../client/api';
import { forgetKept } from '../client/kept';
import type { Account } from '../client/useMe';

/**
 * Asked of somebody who has just logged in to their account from a browser
 * that had been learning as a guest: whether to bring that learning to the
 * account. Nothing is brought unless they say so. It may be somebody else's,
 * on a computer more than one person uses.
 */
export function GuestOfferCard({ me, refresh }: Account) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const learning = me?.guestOffer?.learning;
  if (!me || !learning) return null;

  async function answer(what: 'learning' | 'decline') {
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/guest/offer', { answer: what });
      // The courses on this page were read before they were brought over.
      forgetKept();
      await refresh();
      if (what === 'learning') window.location.reload();
    } catch (thrown) {
      setError(said(thrown));
      setBusy(false);
    }
  }

  const count = (n: number) => n.toLocaleString('en-US');
  return (
    <section className="sheet stack offer" aria-labelledby="offer-title">
      <h2 id="offer-title">Bring your learning with you?</h2>
      <p>Some learning was done on this device before you logged in.</p>
      <div className="stats">
        <span>
          <b>{count(learning.courses)}</b>
          {learning.courses === 1 ? 'Course' : 'Courses'}
        </span>
        <span>
          <b>{count(learning.lessons)}</b>
          {learning.lessons === 1 ? 'Lesson' : 'Lessons'}
        </span>
        <span>
          <b>{count(learning.xp)}</b>
          XP
        </span>
      </div>
      <p>Would you like to add this progress to your account?</p>
      {(me.guestOffer?.pro || (me.guestOffer?.orders ?? 0) > 0) && (
        <p className="note">
          Something was bought on this device too. That is kept apart from this, and is not moved either way: see <a href="/settings/#plan">Settings</a>.
        </p>
      )}
      {error && (
        <p className="said" data-tone="bad" role="alert">
          {error}
        </p>
      )}
      <div className="offer-answers">
        <button className="button sunny" type="button" disabled={busy} onClick={() => void answer('learning')}>
          Keep my progress →
        </button>
        <button className="textlink" type="button" disabled={busy} onClick={() => void answer('decline')}>
          Just log me in
        </button>
      </div>
    </section>
  );
}
