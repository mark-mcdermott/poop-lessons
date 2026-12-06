import { useEffect, useState, type SubmitEvent, type ReactNode } from 'react';
import { auth } from '../client/auth';
import { guestInfo } from '../client/guest';
import type { Account } from '../client/useMe';
import { AuthForm } from './AuthForm';
import { GetPro } from './GetPro';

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

/**
 * The page a form for getting in stands on. On a wide screen the Professor and a few words stand beside the form,
 * so the page is a composed thing and not a small card alone; on a phone the form fills the screen and stands alone.
 */
function Entry({ children }: { children: ReactNode }) {
  return (
    <main className="wrap-wide entry">
      <div className="entry-art" aria-hidden="true">
        <img src="/brand/professor-poo.webp?v=2" width={725} height={900} alt="" />
        <p className="entry-line">Learn anything, one sitting at a time.</p>
        <ul className="perks">
          <li>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round">
              <path d="M13 2 5 14h6l-1 8 9-12h-6z" />
            </svg>
            3-minute lessons
          </li>
          <li>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="9" />
              <path d="M8 12.5l2.8 2.8L16.2 9.5" />
            </svg>
            Free to start
          </li>
        </ul>
      </div>
      <section className="sheet stack entry-card">{children}</section>
    </main>
  );
}

/** Who to write to, for somebody who cannot get back to a purchase by themselves. */
function Support() {
  const [address, setAddress] = useState<string | null>(null);
  useEffect(() => void guestInfo().then((info) => setAddress(info.support)), []);
  return <> If you can no longer get to that browser, {address ? <>write to <a href={`mailto:${address}`}>{address}</a></> : 'reply to the email we sent you'} and we will help.</>;
}

/** The account: who is logged in, the plan they are on, and the ways out. */
export function AccountPage({ me, refresh }: Account) {
  const [query, setQuery] = useState<URLSearchParams | null>(null);

  useEffect(() => setQuery(new URLSearchParams(window.location.search)), []);

  if (me === undefined || query === null) return <main className="wrap" aria-busy="true" />;

  const token = query.get('token');
  if (token) {
    return (
      <Entry>
          <ResetForm token={token} />
      </Entry>
    );
  }

  // The log in page used to be at /account/. Links in old emails still point there, so they are passed along whole.
  const old = window.location.pathname.startsWith('/account');

  // A link that could not do what it was for says so here, above the way in.
  const LINK_SAID: Record<string, string> = {
    old: 'That link has run out or was already used. Ask for a new one below.',
    taken: 'That address has an account of its own now. Log in to it below, in the browser you were learning in, and you will be asked whether to bring what you did as a guest.',
    browser: 'That link only works in the browser Pro was bought in: that is how we know the purchase is yours. Open it there. You can change or cancel the plan from Settings in that browser too.',
    failed: 'Something went wrong opening that link. Ask for a new one below.',
  };
  const linkSaid = LINK_SAID[query.get('link') ?? ''];

  // Buying Pro from outside, with or without an account. Somebody already on Pro has nothing to buy.
  if (query.has('pro') && me?.tier !== 'pro') {
    return (
      <Entry>
          <GetPro me={me} refresh={refresh} />
      </Entry>
    );
  }

  // A guest is logged in, in a way, but has no account: the way to one is here for them too. Logging in to an account
  // they already have, or asking for a link, both keep what they did.
  if (me === null || me.guest) {
    if (old && me === null) {
      window.location.replace(`/login/${window.location.search}`);
      return <main className="wrap" aria-busy="true" />;
    }
    return (
      <Entry>
          {linkSaid && (
            <p className="said" data-tone="bad" role="alert">
              {linkSaid}
              {query.get('link') === 'browser' && <Support />}
            </p>
          )}
          <AuthForm
            start={query.has('forgot') ? 'forgot' : query.has('new') ? 'signup' : 'login'}
            guest={me?.guest === true}
            onSignedIn={() => {
              void refresh();
              window.location.assign('/dashboard/');
            }}
          />
      </Entry>
    );
  }

  // Logged in already. The old address was also where the plan lived, so it leads to settings, with anything in the address (a payment just made) passed along. The log in page itself leads home.
  // Logged in to an account, and here because a link could not do what it was for: that is said, and not passed over
  // on the way to their courses. Somebody who opens a buyer's link in the wrong browser must be told why nothing happened.
  if (linkSaid) {
    return (
      <Entry>
          <p className="said" data-tone="bad" role="alert">
            {linkSaid.replace(/ (Ask for a new one|Log in to it) below.*$/, '')}
            {query.get('link') === 'browser' && <Support />}
          </p>
          <p>
            You are logged in as <strong>{me.email}</strong>, and nothing about your account has changed.
          </p>
          <div>
            <a className="button" href="/dashboard/">
              Back to my courses
            </a>
          </div>
      </Entry>
    );
  }

  window.location.replace(old ? `/settings/${window.location.search}` : '/dashboard/');
  return <main className="wrap" aria-busy="true" />;
}
