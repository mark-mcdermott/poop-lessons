import { FREE_COURSE_LIMIT } from '@pooplessons/lessons';
import { useEffect, useState, type SubmitEvent } from 'react';
import { api, said } from '../client/api';
import { auth } from '../client/auth';
import { remembered } from '../client/remembered';
import { IN_APP } from '../client/server';
import type { Account } from '../client/useMe';
import { AuthForm } from './AuthForm';

/** Choosing a new password, from the link in the email. */
function ResetForm({ token }: { token: string }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<{ tone: 'good' | 'bad'; says: string } | null>(null);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await auth.resetPassword({ newPassword: password, token });
    setBusy(false);
    setState(
      error
        ? { tone: 'bad', says: 'That link has run out or was already used. Ask for a new one from the log in form.' }
        : { tone: 'good', says: 'Your password is changed. Log in with the new one.' },
    );
  }

  return (
    <form className="stack" onSubmit={submit}>
      <h2>Choose a new password</h2>
      <label className="field">
        <span>New password</span>
        <input type="password" required minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" />
        <small className="note">At least 8 characters.</small>
      </label>
      {state && (
        <p className="said" data-tone={state.tone} role="status">
          {state.says} {state.tone === 'good' && <a href="/account/">Log in</a>}
        </p>
      )}
      <button className="button" type="submit" disabled={busy || state?.tone === 'good'}>
        Save my new password
      </button>
    </form>
  );
}

/** The account: who is logged in, the plan they are on, and the ways out. */
export function AccountPage({ me, refresh }: Account) {
  const [query, setQuery] = useState<URLSearchParams | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');

  useEffect(() => setQuery(new URLSearchParams(window.location.search)), []);

  if (me === undefined || query === null) return <main className="wrap" aria-busy="true" />;

  const token = query.get('token');
  if (token) {
    return (
      <main className="wrap">
        <section className="sheet">
          <ResetForm token={token} />
        </section>
      </main>
    );
  }

  if (me === null) {
    return (
      <main className="wrap">
        <section className="sheet">
          <AuthForm start={query.has('forgot') ? 'forgot' : 'login'} onSignedIn={() => window.location.assign('/')} />
        </section>
      </main>
    );
  }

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

  async function logOut() {
    await auth.signOut();
    remembered.forget();
    window.location.assign('/');
  }

  async function deleteAccount(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: refused } = await auth.deleteUser({ password });
    if (refused) {
      setError('That password is not right, so nothing was deleted.');
      setBusy(false);
      return;
    }
    remembered.forget();
    window.location.assign('/');
  }

  const checkout = query.get('checkout');

  return (
    <main className="wrap stack" style={{ '--gap': '1.5rem' } as React.CSSProperties}>
      <div>
        <h1 className="page-title" style={{ fontSize: 'clamp(2rem, 7vw, 3rem)' }}>Account</h1>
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
        <h2>{me.name}</h2>
        <p>{me.email}</p>
        <div>
          <button className="button sunny" type="button" onClick={logOut}>
            Log out
          </button>
        </div>
      </section>

      <section className="sheet stack">
        <h2>{me.tier === 'pro' ? 'You are on Pro' : 'You are on the free plan'}</h2>
        {me.tier === 'pro' ? (
          <>
            <p>As many courses as you like, and the tutor in every lesson.</p>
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
              off and adds a tutor you can ask about the part of a lesson you are on.
            </p>
            {IN_APP ? null : me.billingOpen ? (
              <div>
                <button className="button" type="button" disabled={busy} onClick={() => go('/api/billing/checkout')}>
                  Go Pro
                </button>
              </div>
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

      <section className="sheet stack">
        <h2>Delete my account</h2>
        <p>This removes your account, your courses and everything you have learned. It cannot be undone.</p>
        {deleting ? (
          <form className="stack" onSubmit={deleteAccount}>
            <label className="field">
              <span>Your password, to confirm</span>
              <input type="password" required value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" />
            </label>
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
