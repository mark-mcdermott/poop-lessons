import {
  costOf,
  DEFAULT_GUEST_LIMITS,
  guestLimitsSchema,
  readGuestLimits,
  roomFor,
  type GuestDay,
  type GuestLimits,
  type GuestSpend,
} from '@pooplessons/lessons';
import { BETTER_AUTH_SECRET, TURNSTILE_SECRET_KEY } from 'astro:env/server';
import { and, eq, inArray, isNull, lt, notExists, sql } from 'drizzle-orm';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { getDb } from './db';
import { guestJourney, guestUsage, order, session, setting, subscription, user } from './db/schema';
import { consumeQuota } from './rate-limit';
import { Refused } from './site';

// Guests: people learning with no account yet. This is what stands between
// them and the model's bill: limits whoever runs the site can change without
// a deployment, counts against those limits, and a check that a guest is a
// person. Who a guest is, and what becomes of one, is elsewhere.

// ---- The limits ---------------------------------------------------------------------

const LIMITS_KEY = 'guest-limits';
/** How long limits read from the database are believed before they are read again: a change takes this long to tell, at most. */
const LIMITS_KEPT_MS = 30 * 1000;
let limits: { found: GuestLimits; at: number } | null = null;

/** What a guest may do, as it stands now. */
export async function guestLimits(now: number = Date.now()): Promise<GuestLimits> {
  if (limits && now - limits.at < LIMITS_KEPT_MS) return limits.found;
  const db = await getDb();
  const [row] = await db.select({ value: setting.value }).from(setting).where(eq(setting.key, LIMITS_KEY));
  limits = { found: row ? readGuestLimits(row.value) : DEFAULT_GUEST_LIMITS, at: now };
  return limits.found;
}

/** Sets what a guest may do. What is given must be the whole of it, and sensible: it is refused otherwise, and nothing changes. */
export async function setGuestLimits(given: unknown): Promise<GuestLimits> {
  const read = guestLimitsSchema.safeParse(given);
  if (!read.success) throw new Refused('bad_request', 'Those are not limits that can be kept.', 400);
  const db = await getDb();
  const row = { value: read.data, updatedAt: new Date() };
  await db
    .insert(setting)
    .values({ key: LIMITS_KEY, ...row })
    .onConflictDoUpdate({ target: setting.key, set: row });
  limits = null;
  return read.data;
}

// ---- Counting ------------------------------------------------------------------------

const dayOfUsage = (now: Date) => now.toISOString().slice(0, 10);

/** What all guests together have had today. */
export async function guestDay(now: Date = new Date()): Promise<GuestDay> {
  const db = await getDb();
  const [row] = await db.select().from(guestUsage).where(eq(guestUsage.day, dayOfUsage(now)));
  return { identities: row?.identities ?? 0, courses: row?.courses ?? 0, lessons: row?.lessons ?? 0, spentCentiCents: row?.spentCentiCents ?? 0 };
}

/**
 * Takes one course or one lesson out of what all guests together may have
 * today, if there is one left and the day's budget has room for it. One
 * statement counts and checks, so that servers asking at once cannot go past
 * a limit between them. True when it was taken.
 */
async function takeFromSite(kind: GuestSpend, the: GuestLimits, now: Date): Promise<boolean> {
  const most = kind === 'course' ? the.siteCoursesPerDay : the.siteLessonsPerDay;
  const cost = costOf(kind, the);
  const budget = the.siteDailyBudgetCents * 100;
  if (most <= 0 || cost > budget) return false;
  const column = kind === 'course' ? guestUsage.courses : guestUsage.lessons;
  const one = kind === 'course' ? { courses: 1 } : { lessons: 1 };
  const db = await getDb();
  const taken = await db
    .insert(guestUsage)
    .values({ day: dayOfUsage(now), ...one, spentCentiCents: cost })
    .onConflictDoUpdate({
      target: guestUsage.day,
      set: { [kind === 'course' ? 'courses' : 'lessons']: sql`${column} + 1`, spentCentiCents: sql`${guestUsage.spentCentiCents} + ${cost}` },
      setWhere: sql`${column} < ${most} AND ${guestUsage.spentCentiCents} + ${cost} <= ${budget}`,
    })
    .returning({ day: guestUsage.day });
  return taken.length > 0;
}

/** Counts one more guest as having begun today. */
export async function countGuestBegun(now: Date = new Date()): Promise<void> {
  const db = await getDb();
  await db
    .insert(guestUsage)
    .values({ day: dayOfUsage(now), identities: 1 })
    .onConflictDoUpdate({ target: guestUsage.day, set: { identities: sql`${guestUsage.identities} + 1` } });
}

/** Why a guest was not given what they asked for, in words for them. Each ends by saying what does work: an account. */
const FULL = {
  closed: 'Learning without an account is not open just now. Make a free account and carry on.',
  guest: 'That is as much as can be written in a day without an account. Make a free account, which is quick, and carry on.',
  place: 'A lot has been asked for from where you are today. Make a free account and carry on.',
  site: 'Our guests have kept the Professor busy today. Make a free account and carry on, or come back tomorrow.',
} as const;

/**
 * Whether a guest may have a course planned or a lesson written, counting it
 * if so. It is refused, with what to do, when guests are not let in, when
 * this guest or this address has had its day's worth, or when all guests
 * together have had theirs or have reached the day's budget.
 *
 * The limits that belong to one person are counted first and the one that is
 * everybody's last, so somebody past their own limit takes nothing from what
 * the rest may have.
 */
export async function spendForGuest(
  kind: GuestSpend,
  guest: { id: number },
  address: string | null,
  now: Date = new Date(),
  /** The same course, started again another way in its first minutes: it is not one more of the guest's courses for the day. It is still paid for, so it still comes out of what all guests together may have. */
  again = false,
): Promise<void> {
  const the = await guestLimits(now.getTime());
  const refuse = (why: keyof typeof FULL) => new Refused('guest_limit', FULL[why], 429);
  if (!the.open) throw refuse('closed');
  const at = now.getTime();
  if (!again && !(await consumeQuota(`guest:${guest.id}:${kind}`, kind === 'course' ? the.coursesPerDay : the.lessonsPerDay, at))) throw refuse('guest');
  // A lesson is written when its reader reaches it, by a page that has been open a while: only starting a course is counted by where it was asked from.
  if (!again && kind === 'course' && address && !(await consumeQuota(`ip:${address}:course`, the.coursesPerIpPerDay, at))) throw refuse('place');
  if (!(await takeFromSite(kind, the, now))) {
    console.warn(`Guests have had the day's ${roomFor(kind, await guestDay(now), the) === 'budget' ? 'budget' : `${kind}s`}: a guest was turned away.`);
    throw refuse('site');
  }
}

/**
 * Whether one more guest may begin from this address today, counting it if
 * so. "closed" is nobody may; "full" is that guests may, and this address has
 * begun as many as one address may in a day. The two are told apart so the
 * page can say which, to somebody it has just told no account is needed.
 */
export async function guestDoor(address: string | null, now: Date = new Date()): Promise<'open' | 'closed' | 'full'> {
  const the = await guestLimits(now.getTime());
  // A guest is begun to learn, or to buy: either being open is enough to begin. What they may then do is checked where they do it.
  if (!the.open && !the.proOpen) return 'closed';
  if (address && !(await consumeQuota(`ip:${address}:begin`, the.identitiesPerIpPerDay, now.getTime()))) return 'full';
  return 'open';
}

/** The same, as yes or no. */
export async function mayBeginAsGuest(address: string | null, now: Date = new Date()): Promise<boolean> {
  return (await guestDoor(address, now)) === 'open';
}

// ---- Where a request came from ---------------------------------------------------------

/**
 * A name for the network address a request came from, for counting by. It is
 * the address put through a one-way function with the site's secret: the same
 * address always gives the same name, and the name cannot be turned back into
 * the address, so no address is ever kept. Null when the address is not known,
 * as on a laptop.
 */
export function addressOf(headers: Headers): string | null {
  // On Vercel the first of these is the address the request came from, as Vercel saw it: a sender cannot set it.
  const address = headers.get('x-real-ip') ?? headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (!address) return null;
  return createHmac('sha256', BETTER_AUTH_SECRET ?? 'no-secret')
    .update(address)
    .digest('hex')
    .slice(0, 24);
}

// ---- A person, and not a script ------------------------------------------------------

/** Asks Cloudflare whether the token a browser was given by Turnstile is good. */
export type PersonCheck = (token: string, secret: string) => Promise<boolean>;

let personCheck: PersonCheck = async (token, secret) => {
  const answer = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ secret, response: token }),
    signal: AbortSignal.timeout(8000),
  });
  if (!answer.ok) return false;
  return ((await answer.json()) as { success?: unknown }).success === true;
};

/** Puts another check in, for tests. Gives back the one that was there. */
export function usePersonCheck(another: PersonCheck): PersonCheck {
  const was = personCheck;
  personCheck = another;
  return was;
}

/**
 * Whether whoever is beginning as a guest is a person, by the token their
 * browser was given. The token is checked here, on the server, and never
 * taken on trust.
 *
 * With no secret key the live site says no: it fails shut, so that leaving a
 * setting out cannot open the model to scripts. A laptop and the tests, where
 * there is no Cloudflare, say yes. If Cloudflare cannot be reached it is no.
 */
export async function isPerson(token: string | null | undefined, secret: string | undefined = TURNSTILE_SECRET_KEY, live: boolean = import.meta.env.PROD): Promise<boolean> {
  if (!secret) return !live;
  if (!token || token.length > 4096) return false;
  try {
    return await personCheck(token, secret);
  } catch (error) {
    console.error('Turnstile could not be asked whether a guest is a person.', error);
    return false;
  }
}

// ---- What became of each guest ---------------------------------------------------------

/** Notes that a guest has begun. */
export async function noteGuestBegan(userUuid: string, now: Date = new Date()): Promise<void> {
  const db = await getDb();
  await db.insert(guestJourney).values({ userUuid, startedAt: now }).onConflictDoNothing();
  await countGuestBegun(now);
}

/** Notes, the first time only, that a guest made it an account or bought Pro. Somebody who never was a guest has no row, and nothing is noted. */
export async function noteGuest(userUuid: string, what: 'registered' | 'pro', now: Date = new Date()): Promise<void> {
  const db = await getDb();
  const column = what === 'registered' ? guestJourney.registeredAt : guestJourney.proAt;
  await db
    .update(guestJourney)
    .set(what === 'registered' ? { registeredAt: now } : { proAt: now })
    .where(and(eq(guestJourney.userUuid, userUuid), isNull(column)));
}

/** How many guests there have been, and how many went on to make an account or to buy Pro. */
export async function guestConversion(): Promise<{ guests: number; registered: number; pro: number; registeredRate: number | null; proRate: number | null }> {
  const db = await getDb();
  const [counted] = await db
    .select({
      guests: sql<number>`count(*)::int`,
      registered: sql<number>`count(${guestJourney.registeredAt})::int`,
      pro: sql<number>`count(${guestJourney.proAt})::int`,
    })
    .from(guestJourney);
  const { guests = 0, registered = 0, pro = 0 } = counted ?? {};
  const rate = (part: number) => (guests === 0 ? null : Math.round((part / guests) * 1000) / 1000);
  return { guests, registered, pro, registeredRate: rate(registered), proRate: rate(pro) };
}

// ---- A link that makes a guest an account ------------------------------------------------

/** What a claim link says: which guest, which address they would have, and until when. */
export interface Claim {
  /** The guest's public id. */
  user: string;
  /** The address to be confirmed and made theirs. */
  email: string;
  /** The made-up address the guest had when the link was made. Once they have a real one the link is spent. */
  was: string;
  /** When it stops working, in milliseconds. */
  until: number;
}

const sign = (payload: string) =>
  createHmac('sha256', `claim:${BETTER_AUTH_SECRET ?? ''}`)
    .update(payload)
    .digest('base64url');

/**
 * Makes the token for a link that, opened, proves its opener reads the
 * address and makes the guest an account with it. The token is signed with
 * the site's secret, so nobody can make one, and it names the made-up address
 * the guest has now, so it works once: after it the guest has a real one.
 */
export function claimToken(claim: Claim): string {
  if (!BETTER_AUTH_SECRET) throw new Error('BETTER_AUTH_SECRET is not set, so no link can be signed.');
  const payload = Buffer.from(JSON.stringify(claim)).toString('base64url');
  return `${payload}.${sign(payload)}`;
}

/** What a token says, or null when it is not one of ours, has been altered, or has run out. */
export function readClaim(token: string, now: number = Date.now()): Claim | null {
  if (!BETTER_AUTH_SECRET) return null;
  const [payload, signature, more] = token.split('.');
  if (!payload || !signature || more !== undefined) return null;
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const claim = JSON.parse(Buffer.from(payload, 'base64url').toString()) as Partial<Claim>;
    if (typeof claim.user !== 'string' || typeof claim.email !== 'string' || typeof claim.was !== 'string' || typeof claim.until !== 'number') return null;
    return claim.until > now ? (claim as Claim) : null;
  } catch {
    return null;
  }
}

/** An address as it is compared and kept: no space round it, no capitals. */
export function tidyEmail(given: string): string {
  return given.trim().toLowerCase();
}

/** Whether an address is one of the made-up ones a guest has. */
export function isGuestAddress(email: string): boolean {
  return email.endsWith(`@${GUEST_EMAIL_DOMAIN}`);
}

/** The domain of a guest's made-up address. It ends in ".invalid", which no mail can ever be sent to. */
export const GUEST_EMAIL_DOMAIN = 'guest.pooplessons.invalid';

/**
 * Makes a guest an account, in place: the address that was just proved theirs
 * goes on their own row, so everything they did stays theirs with nothing
 * moved. It says what happened: `claimed`; `spent`, when the link was used
 * already or the guest is gone; or `taken`, when the address has become
 * somebody else's account since the link was sent, which is never joined to
 * on the strength of a link alone.
 */
export async function claimGuest(claim: Claim, now: Date = new Date()): Promise<'claimed' | 'spent' | 'taken'> {
  const db = await getDb();
  const email = tidyEmail(claim.email);
  const [holder] = await db.select({ uuid: user.uuid }).from(user).where(eq(user.email, email));
  if (holder) return holder.uuid === claim.user ? 'spent' : 'taken';
  try {
    const made = await db
      .update(user)
      // They stop being called Guest: until they say what to call them, the name is the front of their address, as it is
      // for anybody who joins by a link.
      .set({ email, name: email.split('@')[0] || 'Learner', emailVerified: true, isAnonymous: false, updatedAt: now })
      // Only the guest the link names, only while they are still a guest with the address they had then.
      .where(and(eq(user.uuid, claim.user), eq(user.isAnonymous, true), eq(user.email, claim.was)))
      .returning({ uuid: user.uuid });
    if (made.length === 0) return 'spent';
  } catch (error) {
    // Two links for one address opened at once: the address can be only one account's, and the database says whose.
    if (error instanceof Error && /unique|duplicate/i.test(`${error.message} ${String((error as { cause?: unknown }).cause ?? '')}`)) return 'taken';
    throw error;
  }
  await noteGuest(claim.user, 'registered', now);
  return 'claimed';
}

// ---- Clearing out guests who never came back ----------------------------------------------

/**
 * Deletes guests who have not been back for longer than the limits allow,
 * with everything they did. Somebody who bought anything is never cleared
 * out this way, whatever else: not a guest with a subscription, or one that
 * ever went to the checkout, or one with an order from the shop. It says how
 * many were deleted.
 */
export async function clearIdleGuests(now: Date = new Date(), most = 500): Promise<number> {
  const { idleDays } = await guestLimits(now.getTime());
  const before = new Date(now.getTime() - idleDays * 24 * 60 * 60 * 1000);
  const db = await getDb();
  const idle = await db
    .select({ id: user.id })
    .from(user)
    .where(
      and(
        eq(user.isAnonymous, true),
        lt(user.createdAt, before),
        // A session is touched at most once a day as it is used: none touched since means nobody has been back.
        notExists(db.select({ one: sql`1` }).from(session).where(and(eq(session.userId, user.id), sql`${session.updatedAt} >= ${before}`))),
        notExists(db.select({ one: sql`1` }).from(subscription).where(eq(subscription.userId, user.id))),
        notExists(db.select({ one: sql`1` }).from(order).where(eq(order.userId, user.id))),
      ),
    )
    .limit(most);
  if (idle.length === 0) return 0;
  const gone = await db
    .delete(user)
    .where(
      and(
        inArray(
          user.id,
          idle.map((row) => row.id),
        ),
        // Asked again as it is done: somebody who became an account, or bought, in the moment between is left alone.
        eq(user.isAnonymous, true),
        notExists(db.select({ one: sql`1` }).from(subscription).where(eq(subscription.userId, user.id))),
      ),
    )
    .returning({ id: user.id });
  return gone.length;
}
