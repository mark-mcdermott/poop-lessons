import { dayOf, nextStreak, xpForStreakDay } from '@pooplessons/lessons';
import { eq, sql } from 'drizzle-orm';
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
    .select({ streak: learner.streak, bestStreak: learner.bestStreak, lastActiveDay: learner.lastActiveDay })
    .from(learner)
    .where(eq(learner.userId, userId))
    .limit(1);
  const today = dayOf(now);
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
