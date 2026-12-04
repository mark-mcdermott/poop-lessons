import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { catchLink, getAuth, joins } from './auth';
import { getDb } from './db';
import { user } from './db/schema';
import { guestPurchaseBy, holdsPurchase } from './billing';
import { resolveUser } from './session';
import { LINK_LIFETIME_SECONDS, sendActivateProEmail, sendSaveProgressEmail } from './email';
import { claimGuest, claimToken, readClaim, tidyEmail, type Claim } from './guests';
import { consumeRateLimit } from './rate-limit';
import type { SignedInUser } from './session';
import { originFor, Refused } from './site';

// Making a guest an account: asking for the link, and what opening it does.
// The rules for a guest are in guests.ts; this is the part that needs Better
// Auth, to send its links and to start a session.

/** Asks Better Auth, through its own front door, for a log-in link to an address. */
async function askForLink(request: Request, email: string, callbackURL: string, metadata: Record<string, string>): Promise<Response> {
  const origin = originFor(request);
  const auth = await getAuth();
  const headers = new Headers({ 'content-type': 'application/json', origin });
  // So Better Auth counts the asking against whoever asked, and not against everybody at once.
  for (const name of ['x-forwarded-for', 'x-real-ip']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }
  return auth.handler(new Request(`${origin}/api/auth/sign-in/magic-link`, { method: 'POST', headers, body: JSON.stringify({ email, callbackURL, metadata }) }));
}

/**
 * A guest asks to keep what they did under an address. A link goes to the
 * address, and nothing changes until it is opened: an address somebody typed
 * proves nothing.
 *
 * If the address has no account, the link makes the guest that account. If it
 * has one already, its owner is sent a link that logs them in to it, and it
 * is logging in, in the browser the guest is in, that joins the two. The
 * answer here is the same either way, so the page gives away nothing about
 * who has an account.
 */
export async function askToKeep(account: SignedInUser, given: string, request: Request, address: string | null): Promise<void> {
  if (!account.guest) throw new Refused('not_a_guest', 'This account has an address already.', 409);
  const email = tidyEmail(given);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) throw new Refused('bad_email', 'That does not look like an email address.', 400);
  const counted = [await consumeRateLimit(`keep:${account.id}`, '/site/link/hour'), await consumeRateLimit(`keep-to:${email}`, '/site/link/hour'), address ? await consumeRateLimit(`keep-from:${address}`, '/site/link/hour') : true];
  if (counted.includes(false)) throw new Refused('slow_down', 'That is a lot of links in one hour. Use the last one we sent, or try again in a while.', 429);

  const db = await getDb();
  const [holder] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  if (holder) {
    const name = randomUUID();
    joins.add(name);
    const asked = await askForLink(request, email, '/dashboard/?joined=1', { join: name });
    joins.delete(name);
    if (!asked.ok) console.error(`A link to join a guest to an account was not sent: Better Auth answered ${asked.status}.`);
    return;
  }
  const claim: Claim = { user: account.uuid, email, was: account.email, until: Date.now() + LINK_LIFETIME_SECONDS * 1000 };
  await sendSaveProgressEmail(email, `${originFor(request)}/api/guest/claim?token=${encodeURIComponent(claimToken(claim))}`);
}

/**
 * Starts a session for the account with this address, in whatever browser
 * the request came from, and answers with the redirect that carries its
 * cookie. It is done with one of Better Auth's own log-in links, asked for
 * and opened here, so that a session is only ever made the way Better Auth
 * makes one. Used only for an address that has just been proved.
 */
export async function logInTo(request: Request, email: string, callbackURL: string): Promise<Response> {
  const name = randomUUID();
  const link = catchLink(name);
  // If the asking fails the link never comes: that it never comes is not an error of its own.
  link.catch(() => undefined);
  const asked = await askForLink(request, email, callbackURL, { catch: name });
  if (!asked.ok) throw new Error(`Better Auth would not make a log-in link: ${asked.status}.`);
  const origin = originFor(request);
  const auth = await getAuth();
  // The browser's own cookies go with it: if it is the guest's browser, Better Auth sees it is the same person.
  return auth.handler(new Request(await link, { headers: { origin, cookie: request.headers.get('cookie') ?? '' } }));
}

/**
 * A claim link was opened. If it is good, the guest it names becomes an
 * account with the address it names, and whoever opened it is logged in to
 * that account: opening it proved they read the address. It answers with
 * where to send the browser.
 */
export async function openClaim(request: Request, token: string): Promise<Response> {
  const origin = originFor(request);
  const to = (path: string) => Response.redirect(`${origin}${path}`, 302);
  const claim = readClaim(token);
  if (!claim) return to('/login/?link=old');
  // A guest who bought something: reading the address is not enough, since an address can be mistyped at a checkout
  // and its reader did not pay. The link must be opened in the browser the guest is in, which is what shows the
  // purchase is theirs. Anywhere else it does nothing, and says where to open it.
  const db0 = await getDb();
  const [named] = await db0.select({ id: user.id, guest: user.isAnonymous }).from(user).where(eq(user.uuid, claim.user)).limit(1);
  if (named?.guest && (await holdsPurchase(named.id)) && (await resolveUser(request))?.uuid !== claim.user) return to('/login/?link=browser');
  const outcome = await claimGuest(claim);
  if (outcome === 'taken') return to('/login/?link=taken');
  // Spent: opened before, perhaps a moment ago in another tab. If the address is this guest's account now, opening
  // the link again still proves the address, and logs in to it. Otherwise it is of no more use.
  if (outcome === 'spent') {
    const db = await getDb();
    const [holder] = await db.select({ uuid: user.uuid }).from(user).where(eq(user.email, tidyEmail(claim.email)));
    if (holder?.uuid !== claim.user) return to('/login/?link=old');
  }
  return logInTo(request, tidyEmail(claim.email), outcome === 'claimed' ? '/dashboard/?kept=1' : '/dashboard/');
}

const claimLink = (request: Request, guest: { uuid: string; email: string }, email: string) =>
  `${originFor(request)}/api/guest/claim?token=${encodeURIComponent(claimToken({ user: guest.uuid, email, was: guest.email, until: Date.now() + LINK_LIFETIME_SECONDS * 1000 }))}`;

/**
 * A guest has just bought Pro, giving Stripe an address. A link goes to that
 * address. If it has no account, the link makes the guest that account, with
 * Pro and everything they did, but only when it is opened in the browser
 * they bought in. If it has one already, its owner is sent the way in to it;
 * logging in from the browser they bought in lets them ask for the purchase.
 * A purchase is never put on an account, or made one, on the strength of an
 * address typed at a checkout.
 */
export async function tellBuyer(request: Request, guest: { uuid: string; email: string }, purchaseEmail: string): Promise<void> {
  const db = await getDb();
  const [holder] = await db.select({ id: user.id }).from(user).where(eq(user.email, purchaseEmail));
  if (!holder) return sendActivateProEmail(purchaseEmail, claimLink(request, guest, purchaseEmail));
  const name = randomUUID();
  joins.add(name);
  const asked = await askForLink(request, purchaseEmail, '/dashboard/?joined=1', { join: name });
  joins.delete(name);
  if (!asked.ok) throw new Error(`Better Auth would not send the link: ${asked.status}.`);
}

/**
 * Somebody asks for the way in, giving an address: the one form on the log in
 * page. A link goes to the address and the answer is the same whatever is
 * found, so the page gives nothing away.
 *
 * An address with an account gets a link that logs in to it. An address with
 * none, that a guest gave when buying Pro, is sent the purchase's link again:
 * it works only in the browser they bought in, and says who to write to if
 * that is gone. Any other address gets a link that makes a new account, as
 * logging in by a link always has.
 */
export async function sendWayIn(given: string, request: Request, address: string | null): Promise<void> {
  const email = tidyEmail(given);
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) throw new Refused('bad_email', 'That does not look like an email address.', 400);
  const counted = [await consumeRateLimit(`in-to:${email}`, '/site/link/hour'), address ? await consumeRateLimit(`in-from:${address}`, '/site/link/hour') : true];
  if (counted.includes(false)) throw new Refused('slow_down', 'That is a lot of links in one hour. Use the last one we sent, or try again in a while.', 429);

  const db = await getDb();
  const [holder] = await db.select({ id: user.id }).from(user).where(eq(user.email, email));
  const bought = holder ? null : await guestPurchaseBy(email);
  if (bought) return sendActivateProEmail(email, claimLink(request, bought, email));
  const asked = await askForLink(request, email, '/dashboard/', {});
  if (!asked.ok) console.error(`A log-in link was not sent: Better Auth answered ${asked.status}.`);
}
