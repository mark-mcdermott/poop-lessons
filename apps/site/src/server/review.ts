import {
  newCard,
  offeredNow,
  ratingFromQuiz,
  REVIEW_REST_MS,
  schedule,
  XP,
  type Offered,
  type ReviewCard,
  type ReviewItem,
  type ReviewQueue,
  type ReviewRequest,
  type ReviewResult,
} from '@pooplessons/lessons';
import { and, asc, eq, gt, isNotNull, lte, sql } from 'drizzle-orm';
import { shownAttempt } from './courses';
import { getDb } from './db';
import { course, learner, lesson, question, reviewCard, reviewLog, segment } from './db/schema';
import { mark } from './grader';
import { grantXp, touchStreak } from './rewards';
import type { SignedInUser } from './session';
import { Refused } from './site';

// Bringing questions back. The scheduler is the lessons package's; this keeps
// each card and its history. From Fullstack Wolfpack's `server/review.ts`.

type CardRow = typeof reviewCard.$inferSelect;

export function toCard(row: CardRow): ReviewCard {
  return {
    interval: row.interval,
    repetitions: row.repetitions,
    efactor: row.efactor,
    reps: row.reps,
    lapses: row.lapses,
    due: row.due.toISOString(),
    lastReviewedAt: row.lastReviewedAt?.toISOString() ?? null,
  };
}

export function cardValues(card: ReviewCard) {
  return {
    interval: card.interval,
    repetitions: card.repetitions,
    efactor: card.efactor,
    reps: card.reps,
    lapses: card.lapses,
    due: new Date(card.due),
    lastReviewedAt: card.lastReviewedAt ? new Date(card.lastReviewedAt) : null,
  };
}

/**
 * Makes a question's card the first time it is answered in a lesson. A card
 * already there belongs to review, and is left as it is.
 */
export async function seedReviewCard(userId: number, questionId: number, correct: boolean, now: Date = new Date()): Promise<void> {
  const { card, log } = schedule(newCard(now), ratingFromQuiz(correct), now);
  const db = await getDb();
  const [made] = await db
    .insert(reviewCard)
    .values({ userId, questionId, ...cardValues(card) })
    .onConflictDoNothing({ target: [reviewCard.userId, reviewCard.questionId] })
    .returning({ id: reviewCard.id });
  if (made) await db.insert(reviewLog).values({ cardId: made.id, rating: log.rating, interval: log.interval, efactor: log.efactor });
}

/**
 * How many of an account's due cards are offered now, and how many are kept
 * back. Every due card stays due: this only says how many to show, a
 * handful in any hour, so that a review is a short sitting and the count
 * beside "Review" is not a pile.
 */
async function offering(userId: number, now: Date): Promise<Offered> {
  const db = await getDb();
  const [due, lately] = await Promise.all([
    db.$count(reviewCard, and(eq(reviewCard.userId, userId), lte(reviewCard.due, now))),
    db
      .select({ when: reviewLog.reviewedAt })
      .from(reviewLog)
      .innerJoin(reviewCard, eq(reviewCard.id, reviewLog.cardId))
      // Only reviews: the line written when a lesson's answer first makes a card has no card from before it.
      .where(and(eq(reviewCard.userId, userId), isNotNull(reviewLog.before), gt(reviewLog.reviewedAt, new Date(now.getTime() - REVIEW_REST_MS)))),
  ]);
  return offeredNow(
    due,
    lately.map((row) => row.when),
    now,
  );
}

/** How many questions an account is offered for review now: what the count beside "Review" says. */
export async function dueCount(userId: number, now: Date = new Date()): Promise<number> {
  return (await offering(userId, now)).offered;
}

/** The cards offered now, the longest overdue first, and when the next is offered if none is. */
export async function getReviewQueue(account: SignedInUser, now: Date = new Date()): Promise<ReviewQueue> {
  const db = await getDb();
  const { offered, held, moreAt } = await offering(account.id, now);
  const rows =
    offered === 0
      ? []
      : await db
          .select({ card: reviewCard, question, lessonTitle: lesson.title, courseTitle: course.title })
          .from(reviewCard)
          .innerJoin(question, eq(question.id, reviewCard.questionId))
          .innerJoin(segment, eq(segment.id, question.segmentId))
          .innerJoin(lesson, eq(lesson.id, segment.lessonId))
          .innerJoin(course, eq(course.id, lesson.courseId))
          .where(and(eq(reviewCard.userId, account.id), lte(reviewCard.due, now)))
          .orderBy(asc(reviewCard.due), asc(reviewCard.id))
          .limit(offered);
  const due: ReviewItem[] = rows.map((row) => ({
    cardId: row.card.uuid,
    courseTitle: row.courseTitle,
    lessonTitle: row.lessonTitle,
    question: { id: row.question.uuid, kind: row.question.kind, prompt: row.question.prompt, options: row.question.options },
  }));
  const [next] =
    due.length === 0 && held === 0
      ? await db
          .select({ due: reviewCard.due })
          .from(reviewCard)
          .where(and(eq(reviewCard.userId, account.id), gt(reviewCard.due, now)))
          .orderBy(asc(reviewCard.due))
          .limit(1)
      : [];
  return {
    due,
    held,
    // With some kept back, the next to be offered are those, when a place comes free.
    nextDueAt: held > 0 ? moreAt : (next?.due.toISOString() ?? null),
    total: await db.$count(reviewCard, eq(reviewCard.userId, account.id)),
  };
}

/** Marks a review answer, and schedules the card from whether it was right and how fast. */
export async function gradeReview(account: SignedInUser, request: ReviewRequest, now: Date = new Date()): Promise<ReviewResult> {
  const db = await getDb();
  const [found] = await db
    .select({ card: reviewCard, question })
    .from(reviewCard)
    .innerJoin(question, eq(question.id, reviewCard.questionId))
    .where(and(eq(reviewCard.uuid, request.cardId), eq(reviewCard.userId, account.id)))
    .limit(1);
  if (!found) throw new Refused('not_found', 'That card is not in your reviews.', 404);

  const marked = await mark(found.question, request);
  const { card, log } = schedule(toCard(found.card), ratingFromQuiz(marked.correct, request.responseMs), now);
  await db.update(reviewCard).set(cardValues(card)).where(eq(reviewCard.id, found.card.id));
  const [logged] = await db
    .insert(reviewLog)
    .values({
      cardId: found.card.id,
      rating: log.rating,
      interval: log.interval,
      efactor: log.efactor,
      answerText: marked.answerText,
      before: toCard(found.card),
      // The moment this review is counted from, for how many more are offered this hour.
      reviewedAt: now,
    })
    .returning({ uuid: reviewLog.uuid });
  await db
    .insert(learner)
    .values({ userId: account.id, reviewsDone: 1 })
    .onConflictDoUpdate({ target: learner.userId, set: { reviewsDone: sql`${learner.reviewsDone} + 1`, updatedAt: now } });

  const xp = marked.correct ? XP.reviewCorrect : 0;
  await grantXp(account.id, 'review', xp);
  const streak = await touchStreak(account.id, now);
  // A written answer marked wrong can be looked at once more. It is asked for with this review's own line in the history.
  const appealId = found.question.kind !== 'mcq' && !marked.correct && logged ? logged.uuid : null;
  return { ...shownAttempt(marked, found.question, xp + streak.xp, appealId), dueAt: card.due, intervalDays: card.interval };
}
