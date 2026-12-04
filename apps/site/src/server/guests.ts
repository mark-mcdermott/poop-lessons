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
import { eq, sql } from 'drizzle-orm';
import { createHmac } from 'node:crypto';
import { getDb } from './db';
import { guestUsage, setting } from './db/schema';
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
export async function spendForGuest(kind: GuestSpend, guest: { id: number }, address: string | null, now: Date = new Date()): Promise<void> {
  const the = await guestLimits(now.getTime());
  const refuse = (why: keyof typeof FULL) => new Refused('guest_limit', FULL[why], 429);
  if (!the.open) throw refuse('closed');
  const at = now.getTime();
  if (!(await consumeQuota(`guest:${guest.id}:${kind}`, kind === 'course' ? the.coursesPerDay : the.lessonsPerDay, at))) throw refuse('guest');
  // A lesson is written when its reader reaches it, by a page that has been open a while: only starting a course is counted by where it was asked from.
  if (kind === 'course' && address && !(await consumeQuota(`ip:${address}:course`, the.coursesPerIpPerDay, at))) throw refuse('place');
  if (!(await takeFromSite(kind, the, now))) {
    console.warn(`Guests have had the day's ${roomFor(kind, await guestDay(now), the) === 'budget' ? 'budget' : `${kind}s`}: a guest was turned away.`);
    throw refuse('site');
  }
}

/** Whether one more guest may begin from this address today, counting it if so. */
export async function mayBeginAsGuest(address: string | null, now: Date = new Date()): Promise<boolean> {
  const the = await guestLimits(now.getTime());
  if (!the.open) return false;
  if (address && !(await consumeQuota(`ip:${address}:begin`, the.identitiesPerIpPerDay, now.getTime()))) return false;
  return true;
}

// ---- Where a request came from ---------------------------------------------------------

/**
 * A name for the network address a request came from, for counting by. It is
 * the address put through a one-way function with the site's secret: the same
 * address always gives the same name, and the name cannot be turned back into
 * the address, so no address is ever kept. Null when the address is not known,
 * as on a laptop.
 */
export function addressOf(request: Request): string | null {
  // On Vercel the first of these is the address the request came from, as Vercel saw it: a sender cannot set it.
  const address = request.headers.get('x-real-ip') ?? request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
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
