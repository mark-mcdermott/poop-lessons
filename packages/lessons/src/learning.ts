// The arithmetic of a lesson: what an answer is worth, what a lesson scores,
// and what a day of showing up does to a streak. No database and no network,
// so the server and the tests share it. From Fullstack Wolfpack's
// `core/learning.ts`, with the numbers unchanged.

export function isCorrectMcq(correctIndex: number, selectedIndex: number): boolean {
  return selectedIndex === correctIndex;
}

/** A lesson's score, 0 to 100, over the questions that count. */
export function lessonScore(correct: number, total: number): number {
  if (total <= 0) return 100;
  return Math.round((correct / total) * 100);
}

/** How far through a course somebody is, 0 to 100. */
export function courseProgressPct(lessonsCompleted: number, lessonsTotal: number): number {
  if (lessonsTotal <= 0) return 0;
  return Math.min(100, Math.round((lessonsCompleted / lessonsTotal) * 100));
}

export const XP = {
  quizCorrect: 10,
  /** The attempt is worth something. */
  quizIncorrect: 2,
  lessonBase: 50,
  /** Added at or above `masteryScore`. */
  lessonMasteryBonus: 25,
  masteryScore: 90,
  reviewCorrect: 5,
  streakPerDay: 5,
  /** Streak XP stops growing after a week, so it rewards coming back and not hoarding. */
  streakCapDays: 7,
} as const;

export function xpForQuiz(correct: boolean): number {
  return correct ? XP.quizCorrect : XP.quizIncorrect;
}

export function xpForLesson(score: number): number {
  return XP.lessonBase + (score >= XP.masteryScore ? XP.lessonMasteryBonus : 0);
}

export function xpForStreakDay(streak: number): number {
  return Math.min(streak, XP.streakCapDays) * XP.streakPerDay;
}

// ---- Levels ---------------------------------------------------------------------

/** XP needed to reach a level, counted from level 1 at 0. Each level asks a little more than the last. */
export function xpForLevel(level: number): number {
  const steps = Math.max(0, level - 1);
  return 100 * steps + 25 * steps * (steps - 1);
}

export interface LevelProgress {
  level: number;
  /** XP still needed for the next level. */
  xpToNext: number;
  /** How far through this level, 0 to 100. */
  levelPct: number;
}

export function levelProgress(xp: number): LevelProgress {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level += 1;
  const floor = xpForLevel(level);
  const ceiling = xpForLevel(level + 1);
  return { level, xpToNext: ceiling - xp, levelPct: Math.round(((xp - floor) / (ceiling - floor)) * 100) };
}

// ---- Streaks --------------------------------------------------------------------

export interface StreakResult {
  streak: number;
  /** The first activity of the day: streak XP is due. */
  isNewDay: boolean;
  /** An existing streak grew, as against starting or starting over. */
  continued: boolean;
}

/** A calendar day as `YYYY-MM-DD`, in UTC. Streaks are kept in these. */
export function dayOf(moment: Date): string {
  return moment.toISOString().slice(0, 10);
}

function dayNumber(day: string): number {
  return Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);
}

/** The streak after activity today, given the last day there was any. */
export function nextStreak(lastActiveDay: string | null, today: string, currentStreak: number): StreakResult {
  if (lastActiveDay === null) return { streak: 1, isNewDay: true, continued: false };
  const gap = dayNumber(today) - dayNumber(lastActiveDay);
  if (gap <= 0) return { streak: Math.max(1, currentStreak), isNewDay: false, continued: false };
  if (gap === 1) return { streak: currentStreak + 1, isNewDay: true, continued: true };
  return { streak: 1, isNewDay: true, continued: false };
}

/** The streak as it stands today: one not kept up yesterday or today has ended, whatever the row says. */
export function liveStreak(lastActiveDay: string | null, today: string, storedStreak: number): number {
  if (lastActiveDay === null) return 0;
  return dayNumber(today) - dayNumber(lastActiveDay) <= 1 ? storedStreak : 0;
}
