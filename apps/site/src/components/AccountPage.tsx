import { useEffect, useState, type SubmitEvent } from 'react';
import { auth } from '../client/auth';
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
          {state.says} {state.tone === 'good' && <a href="/login/">Log in</a>}
        </p>
      )}
      <button className="button sunny" type="submit" disabled={busy || state?.tone === 'good'}>
        Save my new password
      </button>
    </form>
  );
}

/** The account: who is logged in, the plan they are on, and the ways out. */
export function AccountPage({ me, refresh }: Account) {
  const [query, setQuery] = useState<URLSearchParams | null>(null);

  useEffect(() => setQuery(new URLSearchParams(window.location.search)), []);

  if (me === undefined || query === null) return <main className="wrap" aria-busy="true" />;

  const token = query.get('token');
  if (token) {
    return (
      <main className="wrap narrow">
        <section className="sheet">
          <ResetForm token={token} />
        </section>
      </main>
    );
  }

  // The log in page used to be at /account/. Links in old emails still point there, so they are passed along whole.
  const old = window.location.pathname.startsWith('/account');

  if (me === null) {
    if (old) {
      window.location.replace(`/login/${window.location.search}`);
      return <main className="wrap" aria-busy="true" />;
    }
    return (
      <main className="wrap narrow">
        <section className="sheet">
          <AuthForm start={query.has('forgot') ? 'forgot' : query.has('new') ? 'signup' : 'login'} onSignedIn={() => window.location.assign('/dashboard/')} />
        </section>
      </main>
    );
  }

  // Logged in already. The old address was also where the plan lived, so it leads to settings, with anything in the address (a payment just made) passed along. The log in page itself leads home.
  window.location.replace(old ? `/settings/${window.location.search}` : '/dashboard/');
  return <main className="wrap" aria-busy="true" />;
}
