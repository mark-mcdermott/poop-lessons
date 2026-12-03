import { dayOf, nextStreak, xpForStreakDay } from '@pooplessons/lessons';
import { desc, eq, sql } from 'drizzle-orm';
import { getDb } from './db';
import { learner, xpEvent } from './db/schema';

type XpKind = (typeof xpEvent.$inferInsert)['kind'];

/** Adds XP to a learner's total and writes down where it came from. Nothing is written for none. */
export async function grantXp(userId: number, kind: XpKind, xp: number): Promise<void> {
  if (xp <= 0) return;
  const db = await getDb();
  await db.insert(xpEvent).values({ userId, kind, xp });
  await db
    .insert(learner)
    .values({ userId, xp })
    .onConflictDoUpdate({ target: learner.userId, set: { xp: sql`${learner.xp} + ${xp}`, updatedAt: new Date() } });
}

export interface StreakUpdate {
  streak: number;
  /** True for the first thing finished today. */
  grew: boolean;
  /** The streak XP that was granted, which is none unless it grew. */
  xp: number;
}

/** Marks today as a day the learner showed up, and pays the day's streak XP the first time. */
export async function touchStreak(userId: number, now: Date = new Date()): Promise<StreakUpdate> {
  const db = await getDb();
  const [row] = await db
    .select({ streak: learner.streak, bestStreak: learner.bestStreak, lastActiveDay: learner.lastActiveDay, timeZone: learner.timeZone })
    .from(learner)
    .where(eq(learner.userId, userId))
    .limit(1);
  const today = dayOf(now, row?.timeZone);
  const next = nextStreak(row?.lastActiveDay ?? null, today, row?.streak ?? 0);
  if (!next.isNewDay) return { streak: next.streak, grew: false, xp: 0 };

  const bestStreak = Math.max(row?.bestStreak ?? 0, next.streak);
  await db
    .insert(learner)
    .values({ userId, streak: next.streak, bestStreak, lastActiveDay: today })
    .onConflictDoUpdate({
      target: learner.userId,
      set: { streak: next.streak, bestStreak, lastActiveDay: today, updatedAt: now },
    });
  const xp = xpForStreakDay(next.streak);
  await grantXp(userId, 'streak', xp);
  return { streak: next.streak, grew: true, xp };
}

/**
 * Keeps the time zone a learner's days are counted in. The last day they
 * were here was written down in the old zone, so it is worked out again in
 * the new one from when they last earned anything: otherwise an evening
 * already counted as tomorrow would cost them tomorrow's day.
 */
export async function chooseTimeZone(userId: number, timeZone: string): Promise<void> {
  const db = await getDb();
  const [row] = await db.select({ timeZone: learner.timeZone, lastActiveDay: learner.lastActiveDay }).from(learner).where(eq(learner.userId, userId)).limit(1);
  if (row?.timeZone === timeZone) return;
  let lastActiveDay = row?.lastActiveDay ?? null;
  if (lastActiveDay) {
    const [last] = await db.select({ at: xpEvent.createdAt }).from(xpEvent).where(eq(xpEvent.userId, userId)).orderBy(desc(xpEvent.createdAt)).limit(1);
    if (last) lastActiveDay = dayOf(last.at, timeZone);
  }
  await db
    .insert(learner)
    .values({ userId, timeZone })
    .onConflictDoUpdate({ target: learner.userId, set: { timeZone, lastActiveDay, updatedAt: new Date() } });
}
