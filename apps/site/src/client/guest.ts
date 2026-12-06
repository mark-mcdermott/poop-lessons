import { api } from './api';
import { auth } from './auth';
import { remembered } from './remembered';
import { IN_APP } from './server';

// Beginning to learn with no account: asking whether that is open, showing
// the server that a person is asking, and beginning.

interface GuestInfo {
  /** Whether somebody may learn with no account. */
  open: boolean;
  /** Whether somebody may buy Pro with no account. A switch of its own. */
  proOpen: boolean;
  /** Where to write for help, if the site has said. */
  support: string | null;
  /** The key Turnstile needs in the browser, or null where there is none (a laptop). */
  siteKey: string | null;
}

let info: Promise<GuestInfo> | null = null;

/** Whether somebody may begin with no account here, asked once a page. Never in the phone apps, which have an account from the start. */
export function guestInfo(): Promise<GuestInfo> {
  const closed = { open: false, proOpen: false, siteKey: null, support: null };
  if (IN_APP) return Promise.resolve(closed);
  info ??= api.get<GuestInfo>('/api/guest').catch(() => closed);
  return info;
}

interface Turnstile {
  render(where: HTMLElement, options: Record<string, unknown>): string;
  remove(widget: string): void;
}

let script: Promise<Turnstile> | null = null;

/** Cloudflare's script, fetched the first time it is wanted and not before: a visitor who never begins is never sent to Cloudflare. */
function turnstile(): Promise<Turnstile> {
  script ??= new Promise((resolve, reject) => {
    const tag = document.createElement('script');
    tag.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    tag.async = true;
    tag.onload = () => {
      const loaded = (window as unknown as { turnstile?: Turnstile }).turnstile;
      if (loaded) resolve(loaded);
      else reject(new Error('Turnstile did not load.'));
    };
    tag.onerror = () => {
      script = null;
      reject(new Error('Turnstile could not be fetched.'));
    };
    document.head.append(tag);
  });
  return script;
}

/**
 * A token from Turnstile saying a person is here, for the server to check.
 * Nothing is asked of the person unless Cloudflare is unsure, and then its
 * own box appears at the foot of the page. Null when no token was to be had
 * in a reasonable time: the server will then say no, and the page offers an
 * account in place of beginning as a guest.
 */
async function personToken(siteKey: string): Promise<string | null> {
  try {
    const api = await turnstile();
    const where = document.createElement('div');
    where.className = 'person-check';
    document.body.append(where);
    return await new Promise<string | null>((resolve) => {
      let widget = '';
      const done = (token: string | null) => {
        clearTimeout(tooLong);
        if (widget) api.remove(widget);
        where.remove();
        resolve(token);
      };
      const tooLong = setTimeout(() => done(null), 30_000);
      widget = api.render(where, {
        sitekey: siteKey,
        // Shown only if Cloudflare needs the person to do something.
        appearance: 'interaction-only',
        callback: (token: string) => done(token),
        'error-callback': () => done(null),
        'timeout-callback': () => done(null),
      });
    });
  } catch {
    return null;
  }
}

/**
 * Begins as a guest, if that is open and the server takes whoever asks for a
 * person. "begun" when there is now a session. Otherwise there is not, and an
 * account should be offered as it always was: "busy" when the reason is that
 * this network has begun as many guests as one may in a day, which is worth
 * saying, and "no" for any other.
 */
export async function beginAsGuest(to: 'learn' | 'buy' = 'learn'): Promise<'begun' | 'busy' | 'no'> {
  const { open, proOpen, siteKey } = await guestInfo();
  if (!(to === 'buy' ? proOpen : open)) return 'no';
  const token = siteKey ? await personToken(siteKey) : null;
  if (siteKey && !token) return 'no';
  const { error } = await auth.signIn.anonymous({ fetchOptions: { headers: token ? { 'x-turnstile-token': token } : {} } });
  if (error) return error.code === 'GUESTS_BUSY' ? 'busy' : 'no';
  remembered.forget();
  return 'begun';
}
