import { useState, type SubmitEvent } from 'react';
import { auth } from '../client/auth';
import { remembered } from '../client/remembered';
import { IN_APP } from '../client/server';

type Mode = 'signup' | 'login' | 'forgot';

interface Props {
  /** Which form to open on. */
  start?: Mode;
  /** Said above the form, when the form is in the way of something. */
  lead?: string;
  /** Called once somebody is logged in. */
  onSignedIn: () => void;
}

const SUBMIT: Record<Mode, string> = { signup: 'Make my account', login: 'Log in', forgot: 'Email me a link' };

/** Making an account, logging in, and asking for a new password, in one place. */
export function AuthForm({ start = 'signup', lead, onSignedIn }: Props) {
  const [mode, setMode] = useState<Mode>(start);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set once a link has been emailed: the form is done and says where to look. */
  const [sent, setSent] = useState<string | null>(null);

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'signup') {
        const { error: refused } = await auth.signUp.email({ name: name.trim() || email.split('@')[0] || 'Learner', email, password, callbackURL: "/?verified=1" });
        if (refused) throw new Error(refused.message ?? 'That account could not be made.');
        setSent(
          `Check ${email} for a link to confirm your address. It works for an hour.${IN_APP ? ' Then come back here and log in.' : ''}`,
        );
      } else if (mode === 'login') {
        const { error: refused } = await auth.signIn.email({ email, password });
        if (refused) {
          throw new Error(
            refused.status === 403
              ? 'Confirm your email first. We just sent the link again.'
              : 'That email and password do not match an account.',
          );
        }
        remembered.forget();
        onSignedIn();
      } else {
        await auth.requestPasswordReset({ email, redirectTo: "/login/" });
        setSent(`If ${email} has an account, a link to choose a new password is on its way.`);
      }
    } catch (thrown) {
      setError(thrown instanceof Error ? thrown.message : 'Something went wrong. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (sent) {
    return (
      <div className="stack">
        <h2>Check your inbox</h2>
        <p>{sent}</p>
        <button type="button" className="textlink" onClick={() => { setSent(null); setMode('login'); }}>
          Back to log in
        </button>
      </div>
    );
  }

  return (
    <form className="stack" onSubmit={submit}>
      <h2>{mode === 'signup' ? 'Make an account' : mode === 'login' ? 'Log in' : 'Choose a new password'}</h2>
      {lead && <p>{lead}</p>}
      {mode === 'signup' && (
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" />
        </label>
      )}
      <label className="field">
        <span>Email</span>
        <input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" />
      </label>
      {mode !== 'forgot' && (
        <label className="field">
          <span>Password</span>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
          />
          {mode === 'signup' && <small className="note">At least 8 characters.</small>}
        </label>
      )}
      {error && (
        <p className="said" data-tone="bad" role="alert">
          {error}
        </p>
      )}
      <button className="button sunny" type="submit" disabled={busy}>
        {busy ? <i className="waiting" /> : null}
        {SUBMIT[mode]}
      </button>
      <p className="note">
        {mode === 'signup' ? (
          <>
            Already have one?{' '}
            <button type="button" className="textlink" onClick={() => setMode('login')}>
              Log in
            </button>
          </>
        ) : (
          <>
            <button type="button" className="textlink" onClick={() => setMode('signup')}>
              Make an account
            </button>
            {mode === 'login' && (
              <>
                {' or '}
                <button type="button" className="textlink" onClick={() => setMode('forgot')}>
                  choose a new password
                </button>
              </>
            )}
          </>
        )}
      </p>
    </form>
  );
}
