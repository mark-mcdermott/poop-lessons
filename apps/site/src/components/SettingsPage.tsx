import { DEPTH_LABEL, DEPTH_MEANS, DEPTHS, DIFFICULTIES, DIFFICULTY_LABEL, FREE_COURSE_LIMIT, type Depth, type Difficulty } from '@pooplessons/lessons';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { api, said } from '../client/api';
import { auth } from '../client/auth';
import { forgetKept, useKept } from '../client/kept';
import { GuestLimitsForm, MovePurchaseForm } from './GuestLimitsForm';
import { LEVEL_MEANS, Pick } from './StartCourse';
import { logOut } from '../client/logout';
import { remembered } from '../client/remembered';
import { IN_APP } from '../client/server';
import type { Account } from '../client/useMe';
import { costOf, type Price } from './price';


/** A moment as a day, said the long way: December 31, 2026. */
const day = (moment: string) => new Date(moment).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });

/** The plan somebody is on, logging out, and deleting the account. */
export function SettingsPage({ me, refresh }: Account) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [rewritten, setRewritten] = useState(false);
  const [forgetting, setForgetting] = useState(false);

  const [resent, setResent] = useState(false);
  /** A guest asks to be forgotten. The first press asks if they are sure; the second deletes them and everything they did. */
  async function forgetGuest() {
    if (!forgetting) return setForgetting(true);
    setBusy(true);
    setError(null);
    try {
      await api.remove('/api/guest');
      remembered.forget();
      forgetKept();
      window.location.assign('/');
    } catch (thrown) {
      setError(said(thrown));
      setBusy(false);
    }
  }
  // What Pro costs is asked of the server, which asks Stripe: it is not written into the page, so it cannot be wrong.
  const selling = Boolean(me && me.tier === 'free' && me.billingOpen && !IN_APP);
  const { data: cost } = useKept<{ price: Price | null }>(selling ? '/api/billing/price' : null);
  // A link to "#plan" arrives before there is a plan on the page to go to, so the page is brought to it once there is.
  const plan = useRef<HTMLElement>(null);
  const here = Boolean(me);
  useEffect(() => {
    if (here && window.location.hash === '#plan') plan.current?.scrollIntoView({ block: 'start' });
  }, [here]);

  if (!me) return null;

  async function go(path: string) {
    setBusy(true);
    setError(null);
    try {
      const { url } = await api.post<{ url: string }>(path);
      window.location.assign(url);
    } catch (thrown) {
      setError(said(thrown));
      setBusy(false);
    }
  }

  /** A guest who bought Pro asks for their link again, at the address they gave Stripe. */
  async function sendAgain(email: string) {
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/link', { email });
      setResent(true);
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setBusy(false);
    }
  }

  /** The owner of this account says what to do with what was bought as a guest in the browser they logged in from. */
  async function answerOffer(answer: 'purchases' | 'cancel') {
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/guest/offer', { answer });
      await refresh();
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setBusy(false);
    }
  }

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

  async function deleteAccount(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    // An account made by a link has no password to ask for: Better Auth then wants a log-in from the last day.
    const { error: refused } = await auth.deleteUser(me?.hasPassword ? { password } : {});
    if (refused) {
      setError(
        refused.code === 'PLAN_NOT_CANCELLED' && refused.message
          ? refused.message
          : me?.hasPassword
            ? 'That password is not right, so nothing was deleted.'
            : 'To be sure it is you, log out, log in again with a link, and delete your account within a day of that. Nothing was deleted.',
      );
      setBusy(false);
      return;
    }
    remembered.forget();
    window.location.assign('/');
  }

  const checkout = new URLSearchParams(window.location.search).get('checkout');

  return (
    <main className="wrap stack" style={{ '--gap': '1.5rem' } as React.CSSProperties}>
      <div>
        <h1 className="page-title" style={{ fontSize: 'clamp(2rem, 7vw, 3rem)' }}>Settings</h1>
      </div>

      {checkout === 'done' && me.tier === 'free' && (
        <p className="said" data-tone="good">
          Thank you. Your payment went through and Pro will switch on in a moment.{' '}
          <button type="button" className="textlink" onClick={() => void refresh()}>
            Check again
          </button>
        </p>
      )}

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
      </section>

      {me.guestOffer && (me.guestOffer.pro || me.guestOffer.orders > 0) && (
        // Bought as a guest in the browser this account logged in from. It is kept apart from what was learned, and
        // moves only when the account's owner asks for exactly that.
        <section className="sheet stack">
          <h2>Bought on this device as a guest</h2>
          <p>
            {me.guestOffer.pro
              ? me.guestOffer.second
                ? 'A Pro plan was bought on this device with no account, and your account has Pro already. Nobody needs two: move it here and the second plan is cancelled and refunded in full.'
                : 'A Pro plan was bought on this device with no account. It is not on your account. If it is yours, you can move it here.'
              : 'An order from the shop was made on this device with no account. If it is yours, you can add it to your account.'}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <button className="button" type="button" disabled={busy} onClick={() => void answerOffer('purchases')}>
              {me.guestOffer.pro ? (me.guestOffer.second ? 'Cancel and refund the second plan' : 'Move Pro to my account') : 'Add it to my account'}
            </button>
            {me.guestOffer.pro && !me.guestOffer.second && (
              <button className="button quiet" type="button" disabled={busy} onClick={() => void answerOffer('cancel')}>
                Cancel that plan
              </button>
            )}
          </div>
          <p className="note">Not yours? Leave it. Nothing here moves by itself.</p>
        </section>
      )}

      <section className="sheet stack" id="plan" ref={plan}>
        <h2>{me.tier === 'pro' ? 'You are on Pro' : 'You are on the free plan'}</h2>
        {me.tier === 'pro' ? (
          <>
            <p>As many courses as you like, a stronger model writing your lessons, and the tutor in every lesson.</p>
            {(me.plan.endsAt || me.plan.renewsAt) &&
              // Said plainly, so that nobody who cancelled is left wondering whether it took.
              (me.plan.endsAt ? (
                <p className="said" role="status">
                  Your plan is cancelled. You keep Pro until <strong>{day(me.plan.endsAt)}</strong> and are not charged again. Changed your mind? You
                  can renew it from the button below.
                </p>
              ) : (
                <p className="note">Your plan renews on {day(me.plan.renewsAt ?? '')}.</p>
              ))}
            {me.guest && (
              // Bought with no account. Pro is on here already, and can be changed or cancelled from this browser as it is.
              <p className="said" data-tone="good">
                {me.claimEmail ? (
                  <>
                    One more step: we sent a link to <strong>{me.claimEmail}</strong>. Open it in this browser to put Pro, and everything you have
                    done, under that address, so you can get back to it from anywhere.{' '}
                    {resent ? (
                      'Sent again.'
                    ) : (
                      <button type="button" className="textlink" disabled={busy} onClick={() => void sendAgain(me.claimEmail ?? '')}>
                        Send it again
                      </button>
                    )}
                  </>
                ) : (
                  <>
                    One more step: <a href="/login/?keep=1">put it under your email address</a>, so you can get back to it from
                    anywhere.
                  </>
                )}
              </p>
            )}
            {me.guest && me.claimEmail && (
              <p className="note">
                Not your address? <a href="/login/?keep=1">Use another one</a>.
              </p>
            )}
            {!IN_APP && (
              <div>
                <button className="button quiet" type="button" disabled={busy} onClick={() => go('/api/billing/portal')}>
                  Change or cancel my plan
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            <p>
              Free has every lesson, quiz and review, with {FREE_COURSE_LIMIT} courses under way at a time. Pro takes the limit
              off, has a stronger model write your lessons, and adds a tutor you can ask about the part of a lesson you are on.
            </p>
            {IN_APP ? null : me.billingOpen ? (
              <>
                {cost?.price && (
                  <p>
                    <strong>Pro is {costOf(cost.price)}.</strong> You can cancel whenever you like.
                  </p>
                )}
                <div>
                  <button className="button" type="button" disabled={busy} onClick={() => go('/api/billing/checkout')}>
                    Go Pro
                  </button>
                </div>
                <p className="note">Pro is new and still in beta. What it includes may change as it settles.</p>
              </>
            ) : me.guest ? (
              <p className="note">
                To go Pro, <a href="/login/?keep=1">keep your progress under an email address</a> first.
              </p>
            ) : (
              <p className="note">Pro is not on sale yet.</p>
            )}
          </>
        )}
        {error && !deleting && (
          <p className="said" data-tone="bad" role="alert">
            {error}
          </p>
        )}
      </section>

      {me.admin && (
        // Only whoever runs the site sees this, and the server refuses it to anybody else.
        <section className="sheet stack">
          <h2>Guests</h2>
          <p>What somebody may do with no account. Only you see this.</p>
          <GuestLimitsForm />
          <MovePurchaseForm />
        </section>
      )}

      {me.guest && (
        <section className="sheet stack">
          <h2>You are learning as a guest</h2>
          <p>What you do is kept in this browser only. Keep it under an email address and you can get back to it from anywhere.</p>
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <a className="button sunny" href="/login/?keep=1">
              Keep my progress
            </a>
            {/* With nothing but this browser to know them by, there is no password to ask for: it is asked twice instead. */}
            <button className="button danger" type="button" disabled={busy} onClick={() => void forgetGuest()}>
              {forgetting ? 'Yes, delete everything I did here' : 'Forget me'}
            </button>
          </div>
          {error && (
            <p className="said" data-tone="bad" role="alert">
              {error}
            </p>
          )}
        </section>
      )}

      <section className="sheet stack" hidden={me.guest}>
        <h2>Log out</h2>
        <p>You stay logged in on this device until you log out.</p>
        <div>
          <button className="button sunny" type="button" onClick={() => void logOut()}>
            Log out
          </button>
        </div>
      </section>
      <section className="sheet stack" hidden={me.guest}>
        <h2>Delete my account</h2>
        <p>This removes your account, your courses and everything you have learned. It cannot be undone.</p>
        {deleting ? (
          <form className="stack" onSubmit={deleteAccount}>
            {me.hasPassword ? (
              <label className="field">
                <span>Your password, to confirm</span>
                <input type="password" required value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
              </label>
            ) : (
              <p>Are you sure?{me.tier === 'pro' ? ' Your Pro plan is cancelled with it.' : ''}</p>
            )}
            {error && (
              <p className="said" data-tone="bad" role="alert">
                {error}
              </p>
            )}
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <button className="button danger" type="submit" disabled={busy}>
                Delete my account for good
              </button>
              <button className="button quiet" type="button" onClick={() => { setDeleting(false); setError(null); }}>
                Keep my account
              </button>
            </div>
          </form>
        ) : (
          <div>
            <button className="button danger" type="button" onClick={() => setDeleting(true)}>
              Delete my account
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
