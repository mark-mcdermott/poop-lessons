import { useState, type SubmitEvent } from 'react';
import { api } from '../client/api';
import { auth } from '../client/auth';
import { remembered } from '../client/remembered';
import { IN_APP } from '../client/server';

/** `link` is the way in with no password: an address, and a link sent to it. */
type Mode = 'link' | 'signup' | 'login' | 'forgot';

interface Props {
  /** Which form to open on. */
  start?: Mode;
  /** Said above the form, when the form is in the way of something. */
  lead?: string;
  /** Called once somebody is logged in. */
  onSignedIn: () => void;
  /** True when whoever is here is learning as a guest: a link then keeps what they did, under the address it goes to. */
  guest?: boolean;
}

const SUBMIT: Record<Mode, string> = { link: 'Email me a link', signup: 'Make my account', login: 'Log in', forgot: 'Email me a link' };

/** Making an account, logging in, and asking for a new password, in one place. */
export function AuthForm({ start = 'signup', lead, onSignedIn, guest = false }: Props) {
  // On the website the way in is a link by email, with no password, unless a password was asked for by name. A phone
  // app keeps to passwords: a link would open in the phone's browser and log that in, not the app.
  const [mode, setMode] = useState<Mode>(IN_APP || start === 'forgot' ? start : 'link');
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
      if (mode === 'link' && guest) {
        // What the guest did is kept under this address once the link is opened. The answer is the same whoever's address it is.
        await api.post('/api/guest/save', { email });
        setSent(`Check ${email} for a link. Open it and everything you have done here is kept under that address. It works for an hour.`);
      } else if (mode === 'link') {
        const { error: refused } = await auth.signIn.magicLink({ email, name: email.split('@')[0] || 'Learner', callbackURL: '/dashboard/' });
        if (refused) throw new Error(refused.message ?? 'That link could not be sent.');
        setSent(`Check ${email} for a link. Open it and you are in, with no password. It works for an hour.`);
      } else if (mode === 'signup') {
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
        <button type="button" className="textlink" onClick={() => { setSent(null); setMode(IN_APP ? 'login' : 'link'); }}>
          Back to log in
        </button>
      </div>
    );
  }

  return (
    <form className="stack" onSubmit={submit}>
      <h2>{mode === 'link' ? (guest ? 'Keep your progress' : start === 'signup' ? 'Make an account' : 'Log in') : mode === 'signup' ? 'Make an account' : mode === 'login' ? 'Log in' : 'Choose a new password'}</h2>
      {mode === 'link' && !lead && (
        <p>{guest ? 'Give an email address and we will send a link. Open it and what you have done is kept, and you can get back to it from anywhere.' : 'Give your email address and we will send a link that logs you in. No password needed, whether or not you have an account yet.'}</p>
      )}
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
      {mode !== 'forgot' && mode !== 'link' && (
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
        {mode === 'link' ? (
          <>
            <button type="button" className="textlink" onClick={() => setMode('login')}>
              Use a password instead
            </button>
          </>
        ) : mode === 'signup' ? (
          <>
            Already have one?{' '}
            <button type="button" className="textlink" onClick={() => setMode('login')}>
              Log in
            </button>
            {!IN_APP && (
              <>
                {' or '}
                <button type="button" className="textlink" onClick={() => setMode('link')}>
                  get a link by email
                </button>
              </>
            )}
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
