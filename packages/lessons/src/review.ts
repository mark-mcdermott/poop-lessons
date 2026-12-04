// When a question comes back. Spaced repetition by SM-2, with no dependency
// and no database, from Fullstack Wolfpack's `core/review.ts`. Putting FSRS
// behind the same four functions later changes nothing that calls them.

/** The four marks a review can get. A quiz answer is turned into one by `ratingFromQuiz`. */
export const REVIEW_RATINGS = ['again', 'hard', 'good', 'easy'] as const;
export type ReviewRating = (typeof REVIEW_RATINGS)[number];

/** What is remembered about one learner and one question. */
export interface ReviewCard {
  /** Whole days to the next review. 0 means sooner than a day. */
  interval: number;
  /** Right answers in a row. */
  repetitions: number;
  /** SM-2's ease factor, never under 1.3. */
  efactor: number;
  /** Reviews ever. */
  reps: number;
  /** Misses ever. */
  lapses: number;
  /** When it is next due, as an ISO time. */
  due: string;
  lastReviewedAt: string | null;
}

export interface ReviewLog {
  rating: ReviewRating;
  interval: number;
  efactor: number;
  reviewedAt: string;
}

const MIN_EFACTOR = 1.3;
const DEFAULT_EFACTOR = 2.5;
const DAY_MS = 24 * 60 * 60 * 1000;
/** How soon a missed card comes back: soon enough to land in the same sitting. */
export const RELEARN_MS = 10 * 60 * 1000;

/** SM-2's quality grade for each mark. Under 3 is a miss. */
const GRADE: Record<ReviewRating, number> = { again: 2, hard: 3, good: 4, easy: 5 };

/** A card never seen, due at once. */
export function newCard(now: Date = new Date()): ReviewCard {
  return {
    interval: 0,
    repetitions: 0,
    efactor: DEFAULT_EFACTOR,
    reps: 0,
    lapses: 0,
    due: now.toISOString(),
    lastReviewedAt: null,
  };
}

/** The card after a review, and a line for its history. The same card, mark and time always give the same answer. */
export function schedule(card: ReviewCard, rating: ReviewRating, now: Date = new Date()): { card: ReviewCard; log: ReviewLog } {
  const quality = GRADE[rating];
  let { interval, repetitions, efactor, reps, lapses } = card;

  if (quality >= 3) {
    if (repetitions === 0) interval = 1;
    else if (repetitions === 1) interval = 6;
    else interval = Math.round(interval * efactor);
    repetitions += 1;
  } else {
    // A missed card comes back in the same sitting, not tomorrow. Textbook
    // SM-2 resets to one day, so a wrong answer and a right first answer were
    // scheduled alike, and the thing a learner most needed to see again was
    // the thing they waited a day for. `interval` stays in whole days, so 0
    // means "sooner than a day" and the exact moment lives in `due`.
    repetitions = 0;
    interval = 0;
    lapses += 1;
  }

  // Clamped, so a hard card's ease cannot spiral to nothing.
  efactor = Math.max(MIN_EFACTOR, efactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02)));
  reps += 1;

  const reviewedAt = now.toISOString();
  const due = new Date(now.getTime() + (interval === 0 ? RELEARN_MS : interval * DAY_MS)).toISOString();
  return {
    card: { interval, repetitions, efactor, reps, lapses, due, lastReviewedAt: reviewedAt },
    log: { rating, interval, efactor, reviewedAt },
  };
}

export function isDue(card: Pick<ReviewCard, 'due'>, now: Date = new Date()): boolean {
  return new Date(card.due).getTime() <= now.getTime();
}

/** The cards due now, the longest overdue first. */
export function dueQueue<T extends { due: string }>(cards: T[], now: Date = new Date()): T[] {
  return cards.filter((card) => isDue(card, now)).sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime());
}

/** A quiz answer as a review mark: wrong is `again`, right is `good`, and right in under five seconds is `easy`. */
export function ratingFromQuiz(correct: boolean, responseMs?: number): ReviewRating {
  if (!correct) return 'again';
  return responseMs !== undefined && responseMs < 5000 ? 'easy' : 'good';
}

// ---- How many at a time --------------------------------------------------------------

/**
 * The most questions offered for review in one go. However many are due,
 * a learner is shown a handful: a count of sixteen beside "Review" reads as
 * a chore, and five as a sitting.
 */
export const REVIEW_SITTING = 5;

/** How long after a question is reviewed its place in the handful is free again. */
export const REVIEW_REST_MS = 60 * 60 * 1000;

export interface Offered {
  /** How many of the due questions are offered now. */
  offered: number;
  /** How many are due but kept back for later. */
  held: number;
  /** When some of those kept back are next offered, as far as can be told now. Null when none is kept back, or when the next come only after some of those offered are done. */
  moreAt: string | null;
}

/**
 * How many of the questions that are due to offer now. No more than a
 * handful in any hour: each one reviewed takes a place for an hour, and
 * then gives it back. Nothing about when a question is due changes; the
 * rest wait their turn, the longest overdue going first.
 */
export function offeredNow(due: number, reviewedLately: readonly Date[], now: Date): Offered {
  const lately = reviewedLately.filter((when) => now.getTime() - when.getTime() < REVIEW_REST_MS && when.getTime() <= now.getTime());
  const offered = Math.min(Math.max(0, due), Math.max(0, REVIEW_SITTING - lately.length));
  const held = Math.max(0, due) - offered;
  const first = lately.length > 0 ? Math.min(...lately.map((when) => when.getTime())) : null;
  // With every place taken, one comes free an hour after the earliest of the reviews still counted. While some
  // are still offered, more come only once those are done, and no time can be given for that.
  const moreAt = held > 0 && offered === 0 && first !== null ? new Date(first + REVIEW_REST_MS).toISOString() : null;
  return { offered, held, moreAt };
}
