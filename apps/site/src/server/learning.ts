import {
  accuracyPct,
  dayBefore,
  dayOf,
  evaluateBadges,
  courseLimitFor,
  tutorPerDayFor,
  definesPerDayFor,
  completeRequestSchema,
  lessonScore,
  XP,
  levelProgress,
  liveStreak,
  newlyEarned,
  xpForLesson,
  xpForQuiz,
  type AnswerRequest,
  type AnswerResult,
  type LearnerStats,
  type LessonCompletion,
  type Me,
  type Progress,
} from '@pooplessons/lessons';
import { and, asc, eq, gte, inArray, isNotNull, min } from 'drizzle-orm';
import { billingOpen, planDatesOf, tierOf, purchaseEmailOf } from './billing';
import { offerFor } from './merge';
import { appealOf, depthOf, ensureWritten, levelOf, listCourses, ownedLesson, shownAttempt, touchCourse } from './courses';
import { avatarOf } from './avatars';
import { getDb } from './db';
import { isAdmin } from './feedback';
import { guestLimits } from './guests';
import { account as credential, attempt, course, learner, lesson, lessonProgress, question, segment, user } from './db/schema';
import { mark } from './grader';
import { lessonReadAgain } from './list';
import { dueCount, seedReviewCard } from './review';
import { grantXp, touchStreak } from './rewards';
import type { SignedInUser } from './session';
import { afterResponse, Refused } from './site';

// The loop of a lesson: an answer is marked and paid for, and a finished
// lesson is scored, counted towards the day's streak, and followed by the
// writing of the next. The arithmetic is the lessons package's. From Fullstack
// Wolfpack's `server/learning.ts`.

/**
 * Marks an answer to a question in a lesson. Only the first answer to a
 * question counts: asking again gives back what was said the first time, and
 * pays nothing, so a question cannot be farmed.
 */
export async function submitAnswer(account: SignedInUser, request: AnswerRequest, now: Date = new Date()): Promise<AnswerResult> {
  const db = await getDb();
  const [found] = await db
    .select({ question, courseId: course.id })
    .from(question)
    .innerJoin(segment, eq(segment.id, question.segmentId))
    .innerJoin(lesson, eq(lesson.id, segment.lessonId))
    .innerJoin(course, eq(course.id, lesson.courseId))
    .where(and(eq(question.uuid, request.questionId), eq(course.userId, account.id)))
    .limit(1);
  if (!found) throw new Refused('not_found', 'That question is not in your lessons.', 404);
  const asked = found.question;

  const before = and(eq(attempt.userId, account.id), eq(attempt.questionId, asked.id));
  const [already] = await db.select().from(attempt).where(before).limit(1);
  if (already) return shownAttempt(already, asked, 0, appealOf(already, asked));

  const marked = await mark(asked, request);
  const [saved] = await db
    .insert(attempt)
    .values({ userId: account.id, questionId: asked.id, ...marked })
    .onConflictDoNothing({ target: [attempt.userId, attempt.questionId] })
    .returning();
  // Two answers arrived together and the other was first. It is the one that stands.
  if (!saved) {
    const [first] = await db.select().from(attempt).where(before).limit(1);
    if (first) return shownAttempt(first, asked, 0, appealOf(first, asked));
    throw new Error('An answer was neither saved nor found.');
  }

  // A guess made before the answer was taught earns nothing and is never brought back.
  const xp = asked.scored ? xpForQuiz(marked.correct) : 0;
  if (asked.scored) {
    await grantXp(account.id, 'answer', xp);
    await seedReviewCard(account.id, asked.id, marked.correct, now);
  }
  return shownAttempt(saved, asked, xp, appealOf(saved, asked));
}

/** What the badges are worked out from, counted fresh. */
export async function learnerStats(userId: number): Promise<LearnerStats & { xp: number; streak: number; lastActiveDay: string | null; timeZone: string | null }> {
  const db = await getDb();
  const [totals] = await db.select().from(learner).where(eq(learner.userId, userId)).limit(1);
  const done = await db
    .select({ score: lessonProgress.score, unscored: lessonProgress.unscored, courseId: lesson.courseId })
    .from(lessonProgress)
    .innerJoin(lesson, eq(lesson.id, lessonProgress.lessonId))
    .where(eq(lessonProgress.userId, userId));
  const sizes = await db
    .select({ courseId: lesson.courseId })
    .from(lesson)
    .innerJoin(course, eq(course.id, lesson.courseId))
    // A detour's lesson counts as a lesson read. It is not a course, so finishing it finishes none.
    .where(and(eq(course.userId, userId), eq(course.detour, false)));
  const size = new Map<number, number>();
  for (const { courseId } of sizes) size.set(courseId, (size.get(courseId) ?? 0) + 1);
  const finished = new Map<number, number>();
  for (const { courseId } of done) finished.set(courseId, (finished.get(courseId) ?? 0) + 1);

  const xp = totals?.xp ?? 0;
  return {
    xp,
    streak: totals?.streak ?? 0,
    lastActiveDay: totals?.lastActiveDay ?? null,
    timeZone: totals?.timeZone ?? null,
    lessonsCompleted: done.length,
    coursesCompleted: [...size].filter(([courseId, lessons]) => (finished.get(courseId) ?? 0) >= lessons).length,
    bestStreak: totals?.bestStreak ?? 0,
    perfectLessons: done.filter((entry) => entry.score === 100 && !entry.unscored).length,
    reviewsDone: totals?.reviewsDone ?? 0,
    level: levelProgress(xp).level,
  };
}

/**
 * Finishes a lesson. Its score is the learner's right answers over the
 * questions that count; a question left unanswered counts as wrong. The first
 * time, it pays the lesson's XP and the day's streak, and the lesson after it
 * starts being written. Finishing it again changes nothing.
 */
export async function completeLesson(account: SignedInUser, lessonUuid: string, now: Date = new Date(), given: unknown = null): Promise<LessonCompletion> {
  const skip = completeRequestSchema.safeParse(given ?? {}).data?.skip === true;
  const db = await getDb();
  const { lesson: row, course: parent } = await ownedLesson(account, lessonUuid);
  if (row.status !== 'ready') throw new Refused('not_ready', 'That lesson is not written yet.', 409);

  const scored = await db
    .select({ id: question.id })
    .from(question)
    .innerJoin(segment, eq(segment.id, question.segmentId))
    .where(and(eq(segment.lessonId, row.id), eq(question.scored, true)));
  const ids = scored.map((entry) => entry.id);
  const correct =
    ids.length > 0
      ? await db.$count(attempt, and(eq(attempt.userId, account.id), inArray(attempt.questionId, ids), eq(attempt.correct, true)))
      : 0;
  const answered = ids.length > 0 ? (await db.selectDistinct({ id: attempt.questionId }).from(attempt).where(and(eq(attempt.userId, account.id), inArray(attempt.questionId, ids)))).length : 0;
  // Finished without being marked: there was nothing to mark, or the reader chose to leave questions unanswered.
  // What was answered is still scored among itself, so the page can say "2 of 2" of the ones that were tried, but
  // the lesson earns no bonus for it and is counted in no tally of scores.
  const unscored = ids.length === 0 || (skip && answered < ids.length);
  const total = unscored ? answered : ids.length;
  const score = unscored && total === 0 ? 0 : lessonScore(correct, total);

  const statsBefore = await learnerStats(account.id);
  const [first] = await db
    .insert(lessonProgress)
    .values({ userId: account.id, lessonId: row.id, score, unscored, completedAt: now })
    .onConflictDoNothing({ target: [lessonProgress.userId, lessonProgress.lessonId] })
    .returning({ id: lessonProgress.id });

  const siblings = await db
    .select({ id: lesson.id, uuid: lesson.uuid, position: lesson.position })
    .from(lesson)
    .where(eq(lesson.courseId, parent.id))
    .orderBy(asc(lesson.position));
  const next = siblings.find((entry) => entry.position === row.position + 1);
  // A detour has no next lesson and is no course: finishing it is not finishing one.
  const completion = { score, correct, total, unscored, nextLessonId: next?.uuid ?? null, courseFinished: !next && !parent.detour };

  if (!first) {
    // Read through again: if it was on the list to come back to, it has been.
    await lessonReadAgain(account.id, row.id);
    return { ...completion, xp: 0, streak: liveStreak(statsBefore.lastActiveDay, dayOf(now, statsBefore.timeZone), statsBefore.streak), streakGrew: false, badges: [] };
  }

  // An unmarked lesson earns what any finished lesson does, and none of what a good score adds.
  const lessonXp = unscored ? XP.lessonBase : xpForLesson(score);
  await grantXp(account.id, 'lesson', lessonXp);
  const streak = await touchStreak(account.id, now);
  await touchCourse(parent.id);
  // So that it is there, or nearly, when the learner comes back for it. Most often it is there already: the page
  // asks for it while this lesson is being read. This is for when it did not, or the asking came to nothing.
  if (next) afterResponse(ensureWritten(next.id), 'Writing the next lesson');

  return {
    ...completion,
    xp: lessonXp + streak.xp,
    streak: streak.streak,
    streakGrew: streak.grew,
    badges: newlyEarned(statsBefore, await learnerStats(account.id)),
  };
}

/** How long somebody is new for: three days from when they began, as a guest or with an account. */
export const SETTLING_MS = 3 * 24 * 60 * 60 * 1000;

/** The account asking, with what its pages show in their header. */
export async function getMe(account: SignedInUser, now: Date = new Date()): Promise<Me> {
  const [stats, tier, reviewsDue, courses, depth, knows] = await Promise.all([
    learnerStats(account.id),
    tierOf(account.id),
    dueCount(account.id, now),
    listCourses(account),
    depthOf(account.id),
    levelOf(account.id),
  ]);
  const db = await getDb();
  const [joined] = await db.select({ at: user.createdAt }).from(user).where(eq(user.id, account.id));
  return {
    id: account.uuid,
    name: account.name,
    settling: joined ? now.getTime() - new Date(joined.at).getTime() < SETTLING_MS : false,
    // A guest's address is made up and reaches nobody: it is not shown as theirs.
    email: account.guest ? '' : account.email,
    guest: account.guest,
    claimEmail: account.guest ? await purchaseEmailOf(account.id) : null,
    guestOffer: account.guest ? null : await offerFor(account.id),
    tier,
    xp: stats.xp,
    level: levelProgress(stats.xp),
    streak: liveStreak(stats.lastActiveDay, dayOf(now, stats.timeZone), stats.streak),
    doneToday: stats.lastActiveDay === dayOf(now, stats.timeZone),
    bestStreak: stats.bestStreak,
    reviewsDue,
    coursesUnderWay: courses.filter((entry) => entry.lessonsCompleted < entry.lessonsTotal).length,
    courseLimit: courseLimitFor(tier, account.guest, await guestLimits()),
    // For a guest, buying has a switch of its own.
    billingOpen: billingOpen() && (!account.guest || (await guestLimits()).proOpen),
    tutorPerDay: tutorPerDayFor(tier, account.guest, await guestLimits()),
    definesPerDay: definesPerDayFor(tier, account.guest, await guestLimits()),
    plan: await planDatesOf(account.id),
    hasPassword: await hasPassword(account.id),
    admin: isAdmin(account),
    depth,
    knows,
    timeZone: stats.timeZone,
    avatar: await avatarOf(account.id),
  };
}

const DAYS_SHOWN = 14;

/** Everything the progress page shows. */
export async function getProgress(account: SignedInUser, now: Date = new Date()): Promise<Progress> {
  const db = await getDb();
  const [me, stats] = await Promise.all([getMe(account, now), learnerStats(account.id)]);
  const answers = await db
    .select({ correct: attempt.correct })
    .from(attempt)
    .innerJoin(question, eq(question.id, attempt.questionId))
    .where(and(eq(attempt.userId, account.id), eq(question.scored, true)));
  // The reader's own days. A day more than is shown is asked for, since their day and the clock's do not start together.
  const zone = stats.timeZone;
  const today = dayOf(now, zone);
  const since = new Date(now.getTime() - (DAYS_SHOWN + 1) * 86_400_000);
  const lately = await db
    .select({ completedAt: lessonProgress.completedAt })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, account.id), gte(lessonProgress.completedAt, since)));
  const perDay = new Map<string, number>();
  for (const { completedAt } of lately) perDay.set(dayOf(completedAt, zone), (perDay.get(dayOf(completedAt, zone)) ?? 0) + 1);
  const days = Array.from({ length: DAYS_SHOWN }, (_, index) => {
    const day = dayBefore(today, DAYS_SHOWN - 1 - index);
    return { day, lessons: perDay.get(day) ?? 0 };
  });
  const [first] = await db.select({ at: min(lessonProgress.completedAt) }).from(lessonProgress).where(eq(lessonProgress.userId, account.id));
  return {
    me,
    firstDay: first?.at ? dayOf(new Date(first.at), zone) : null,
    badges: evaluateBadges(stats),
    lessonsCompleted: stats.lessonsCompleted,
    coursesCompleted: stats.coursesCompleted,
    accuracyPct: answers.length > 0 ? accuracyPct(answers.filter((entry) => entry.correct).length, answers.length) : null,
    days,
  };
}

/** Whether somebody has a password to be asked for. An account made by a link alone, and a guest, have none. */
async function hasPassword(userId: number): Promise<boolean> {
  const db = await getDb();
  const rows = await db.select({ id: credential.id }).from(credential).where(and(eq(credential.userId, userId), eq(credential.providerId, 'credential'), isNotNull(credential.password))).limit(1);
  return rows.length > 0;
}
