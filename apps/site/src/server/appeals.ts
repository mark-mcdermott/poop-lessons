import {
  lessonScore,
  newCard,
  ratingFromQuiz,
  schedule,
  XP,
  xpForQuiz,
  type AnswerResult,
  type AppealRequest,
  type GradeResult,
  type ReviewResult,
} from '@pooplessons/lessons';
import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import { shownAttempt } from './courses';
import { getDb } from './db';
import { attempt, course, lesson, lessonProgress, question, reviewCard, reviewLog, segment } from './db/schema';
import { secondLook } from './grader';
import { consumeRateLimit } from './rate-limit';
import { cardValues, toCard } from './review';
import { grantXp } from './rewards';
import type { SignedInUser } from './session';
import { Refused } from './site';

// A second look. A learner who thinks a written answer was wrongly marked
// wrong asks once, and a second, stronger marker reads the same answer again.
// The mark is either changed to right, and everything that hung on it put
// right too, or kept, with a plainer word on what was missing. There is one
// second look to an answer, and what is looked at is the answer that was
// given: no new words can be added to it.

/** Said of an answer that was right, or was not written, or has had its second look. */
const noSecondLook = () => new Refused('no_appeal', 'There is no second look to take on that answer.', 409);

type Asked = typeof question.$inferSelect;

async function lookAgain(account: SignedInUser, asked: Asked, answerText: string, firstFeedback: string | null): Promise<GradeResult> {
  if (!(await consumeRateLimit(String(account.id), '/site/appeal/user'))) {
    throw new Refused('slow_down', 'That is a lot of second looks. Ask again in a while.', 429);
  }
  let verdict: GradeResult | null;
  try {
    verdict = await secondLook({ prompt: asked.prompt, expectedAnswer: asked.expectedAnswer ?? '', learnerAnswer: answerText, firstFeedback });
  } catch (error) {
    console.error('A second look was not taken.', error);
    throw new Refused('no_marker', 'The second look could not be taken just now. Try again in a moment.', 503);
  }
  if (!verdict) throw new Refused('no_marker', 'There is nobody to take a second look yet: the site has no model key.', 503);
  return verdict;
}

/** A second look at an answer given in a lesson. */
async function appealAttempt(
  account: SignedInUser,
  made: typeof attempt.$inferSelect,
  asked: Asked,
  lessonId: number,
  now: Date,
): Promise<AnswerResult> {
  if (asked.kind === 'mcq' || !asked.scored || made.correct || made.appeal || !made.answerText) throw noSecondLook();
  const verdict = await lookAgain(account, asked, made.answerText, made.feedback);

  const db = await getDb();
  const [changed] = await db
    .update(attempt)
    .set({ correct: verdict.correct, score: verdict.score, feedback: verdict.feedback, appeal: verdict.correct ? 'changed' : 'kept' })
    .where(and(eq(attempt.id, made.id), isNull(attempt.appeal)))
    .returning();
  // Asked for twice at once, and the other was first. Its answer is the one that stands.
  if (!changed) {
    const [stands] = await db.select().from(attempt).where(eq(attempt.id, made.id)).limit(1);
    return shownAttempt(stands ?? made, asked);
  }
  if (!verdict.correct) return shownAttempt(changed, asked);

  // Right after all: it is paid as a right answer, less what the wrong one was paid.
  const xp = xpForQuiz(true) - xpForQuiz(false);
  await grantXp(account.id, 'answer', xp);

  // Its card was made as a missed one. If review has not touched it since, it is made again as a right one.
  const [card] = await db
    .select()
    .from(reviewCard)
    .where(and(eq(reviewCard.userId, account.id), eq(reviewCard.questionId, asked.id)))
    .limit(1);
  if (card && card.reps === 1 && card.lapses === 1) {
    const again = schedule(newCard(now), ratingFromQuiz(true), now);
    await db.update(reviewCard).set(cardValues(again.card)).where(eq(reviewCard.id, card.id));
    await db.insert(reviewLog).values({ cardId: card.id, rating: again.log.rating, interval: again.log.interval, efactor: again.log.efactor });
  }

  // A lesson already finished was scored with this answer wrong. Its score is counted again.
  const [finished] = await db
    .select({ id: lessonProgress.id })
    .from(lessonProgress)
    .where(and(eq(lessonProgress.userId, account.id), eq(lessonProgress.lessonId, lessonId)))
    .limit(1);
  if (finished) {
    const scored = await db
      .select({ id: question.id })
      .from(question)
      .innerJoin(segment, eq(segment.id, question.segmentId))
      .where(and(eq(segment.lessonId, lessonId), eq(question.scored, true)));
    const ids = scored.map((entry) => entry.id);
    const right = await db.$count(attempt, and(eq(attempt.userId, account.id), inArray(attempt.questionId, ids), eq(attempt.correct, true)));
    await db.update(lessonProgress).set({ score: lessonScore(right, ids.length) }).where(eq(lessonProgress.id, finished.id));
  }
  return shownAttempt(changed, asked, xp);
}

/** A second look at an answer given in review. */
async function appealReview(
  account: SignedInUser,
  logged: typeof reviewLog.$inferSelect,
  card: typeof reviewCard.$inferSelect,
  asked: Asked,
  now: Date,
): Promise<ReviewResult> {
  if (asked.kind === 'mcq' || logged.rating !== 'again' || logged.appeal || !logged.answerText) throw noSecondLook();
  const verdict = await lookAgain(account, asked, logged.answerText, null);

  const db = await getDb();
  const [claimed] = await db
    .update(reviewLog)
    .set({ appeal: verdict.correct ? 'changed' : 'kept' })
    .where(and(eq(reviewLog.id, logged.id), isNull(reviewLog.appeal)))
    .returning({ id: reviewLog.id });
  if (!claimed) throw noSecondLook();

  const shown = { correct: verdict.correct, selectedIndex: null, answerText: logged.answerText, feedback: verdict.feedback };
  const appeal = verdict.correct ? ('changed' as const) : ('kept' as const);
  if (!verdict.correct) {
    return { ...shownAttempt({ ...shown, appeal }, asked), dueAt: card.due.toISOString(), intervalDays: card.interval };
  }

  await grantXp(account.id, 'review', XP.reviewCorrect);
  // The card was set back as a missed one. If nothing has happened to it since, it is scheduled from where it was, as a right one.
  const [latest] = await db.select({ id: reviewLog.id }).from(reviewLog).where(eq(reviewLog.cardId, card.id)).orderBy(desc(reviewLog.id)).limit(1);
  let after = toCard(card);
  if (logged.before && latest?.id === logged.id) {
    const again = schedule(logged.before, ratingFromQuiz(true), now);
    after = again.card;
    await db.update(reviewCard).set(cardValues(after)).where(eq(reviewCard.id, card.id));
    await db.update(reviewLog).set({ rating: again.log.rating, interval: again.log.interval, efactor: again.log.efactor }).where(eq(reviewLog.id, logged.id));
  }
  return { ...shownAttempt({ ...shown, appeal }, asked, XP.reviewCorrect), dueAt: after.due, intervalDays: after.interval };
}

/**
 * Takes a second look at a written answer that was marked wrong. The id is
 * the one the mark came with: an answer in a lesson, or a review.
 */
export async function appealAnswer(account: SignedInUser, request: AppealRequest, now: Date = new Date()): Promise<AnswerResult | ReviewResult> {
  const db = await getDb();
  const [inLesson] = await db
    .select({ attempt, question, lessonId: lesson.id })
    .from(attempt)
    .innerJoin(question, eq(question.id, attempt.questionId))
    .innerJoin(segment, eq(segment.id, question.segmentId))
    .innerJoin(lesson, eq(lesson.id, segment.lessonId))
    .innerJoin(course, eq(course.id, lesson.courseId))
    .where(and(eq(attempt.uuid, request.id), eq(attempt.userId, account.id), eq(course.userId, account.id)))
    .limit(1);
  if (inLesson) return appealAttempt(account, inLesson.attempt, inLesson.question, inLesson.lessonId, now);

  const [inReview] = await db
    .select({ log: reviewLog, card: reviewCard, question })
    .from(reviewLog)
    .innerJoin(reviewCard, eq(reviewCard.id, reviewLog.cardId))
    .innerJoin(question, eq(question.id, reviewCard.questionId))
    .where(and(eq(reviewLog.uuid, request.id), eq(reviewCard.userId, account.id)))
    .limit(1);
  if (inReview) return appealReview(account, inReview.log, inReview.card, inReview.question, now);

  throw new Refused('not_found', 'That answer is not one of yours.', 404);
}
