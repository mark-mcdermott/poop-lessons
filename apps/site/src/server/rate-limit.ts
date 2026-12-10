import { AUTH_RATE_LIMIT } from 'astro:env/server';
import { sql } from 'drizzle-orm';
import { getDb } from './db';
import { rateLimit } from './db/schema';

/** On in production. Only tests switch it off, with `AUTH_RATE_LIMIT=off`. */
export const RATE_LIMIT_ON = import.meta.env.PROD && AUTH_RATE_LIMIT !== 'off';

const DAY = 60 * 60 * 24;

/** As Better Auth has a rule: at most `max` requests, `window` seconds apart at most. */
export interface RateRule {
  window: number;
  max: number;
}

/**
 * The site's own routes that are counted, beside Better Auth's. They are the
 * ones that spend money on a model. Each is named like one of Better Auth's
 * paths, and Better Auth is given these rules too: it clears away any row
 * older than the longest window it knows of, and would otherwise clear these
 * early. No Better Auth route has these paths.
 */
export const SITE_RATE_RULES = {
  '/site/course/user': { window: 60 * 60, max: 10 },
  // Named anew when it stopped counting the page's waiting, so nobody is held to a count made the old way.
  '/site/lesson/written': { window: 60 * 60, max: 40 },
  '/site/tutor/user': { window: 10 * 60, max: 30 },
  '/site/define/user': { window: 10 * 60, max: 40 },
  '/site/appeal/user': { window: 60 * 60, max: 30 },
  '/site/avatar/user': { window: 60 * 60, max: 20 },
  // Guests are counted by the day, against limits that are kept in the database and can change. The limit here is
  // not used: the rule is named so that Better Auth keeps a day's rows for a day.
  '/site/guest/day': { window: DAY, max: Number.MAX_SAFE_INTEGER },
  // Asking for a link by email, by whoever asks and by the address it would go to.
  '/site/link/hour': { window: 60 * 60, max: 5 },
} as const satisfies Record<string, RateRule>;

export type SiteRateRule = keyof typeof SITE_RATE_RULES;

/**
 * Counts one request from `subject` to a site route, in Better Auth's
 * `rate_limits` table and the way Better Auth counts: a request more than a
 * window after the last one counted starts the count again, and one that
 * would go past `max` is refused and not counted. It is one statement, so
 * requests arriving together on different servers cannot all slip under it.
 * True when the request may go ahead.
 */
export async function consumeRateLimit(subject: string, route: SiteRateRule): Promise<boolean> {
  if (!RATE_LIMIT_ON) return true;
  const { window, max } = SITE_RATE_RULES[route];
  return countAgainst(`${subject}|${route}`, max, window);
}

/**
 * Counts one more under a name against a limit given now, and not one fixed
 * in the code: a guest's day, whose limits are kept in the database. It
 * counts wherever it runs, tests included, since what it guards is money.
 * Nothing is ever allowed against a limit of none.
 */
export async function consumeQuota(name: string, max: number, now: number = Date.now()): Promise<boolean> {
  return (await takeFromQuota(name, max, now)) !== null;
}

/** The same, saying how many are left of the day's once this one is taken, or null when there was none to take. */
export async function takeFromQuota(name: string, max: number, now: number = Date.now()): Promise<number | null> {
  if (max <= 0) return null;
  // The day is in the name, so a count is of one day by the calendar (in UTC) and starts again at the next,
  // however the requests are spaced. Better Auth clears a day's rows away once they are a day old.
  const count = await counted(`${name}|${new Date(now).toISOString().slice(0, 10)}|/site/guest/day`, max, DAY, now);
  return count === null ? null : Math.max(0, max - count);
}

async function countAgainst(key: string, max: number, window: number, now: number = Date.now()): Promise<boolean> {
  return (await counted(key, max, window, now)) !== null;
}

/** Counts one more under a key, and says what the count now is, or null when it was already at the most. */
async function counted(key: string, max: number, window: number, now: number = Date.now()): Promise<number | null> {
  const windowMs = window * 1000;
  const expired = sql`${now} - ${rateLimit.lastRequest} >= ${windowMs}`;
  const db = await getDb();
  const rows = await db
    .insert(rateLimit)
    .values({ key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimit.key,
      set: { count: sql`CASE WHEN ${expired} THEN 1 ELSE ${rateLimit.count} + 1 END`, lastRequest: now },
      setWhere: sql`${expired} OR ${rateLimit.count} < ${max}`,
    })
    .returning({ count: rateLimit.count });
  return rows[0]?.count ?? null;
}

/** Puts one back that was taken with `takeFromQuota` on the same day, when what it was taken for never happened. */
export async function returnToQuota(name: string, now: number = Date.now()): Promise<void> {
  const db = await getDb();
  await db
    .update(rateLimit)
    .set({ count: sql`GREATEST(${rateLimit.count} - 1, 0)` })
    .where(sql`${rateLimit.key} = ${`${name}|${new Date(now).toISOString().slice(0, 10)}|/site/guest/day`}`);
}
