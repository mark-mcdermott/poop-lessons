import { newCard } from '@pooplessons/lessons';
import { beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/server/db';
import { course, lesson, question, reviewCard, reviewLog, segment, user } from '../src/server/db/schema';
import { getMe } from '../src/server/learning';
import { cardValues, getReviewQueue, gradeReview } from '../src/server/review';
import type { SignedInUser } from '../src/server/session';

// Sixteen questions due at once, against a real Postgres in memory: a learner
// is offered five, and the rest an hour on, with nothing about when each is
// due changed.

let learner: SignedInUser;
const start = new Date('2026-12-04T12:00:00Z');
const at = (minutes: number) => new Date(start.getTime() + minutes * 60_000);

beforeAll(async () => {
  const db = await getDb();
  const [who] = await db.insert(user).values({ name: 'Learner', email: 'learner@example.com', emailVerified: true }).returning();
  learner = { id: who!.id, uuid: who!.uuid, name: who!.name, email: who!.email, guest: false };
  const [made] = await db.insert(course).values({ userId: learner.id, topic: 'bread', title: 'Bread' }).returning();
  const [sitting] = await db.insert(lesson).values({ courseId: made!.id, position: 0, title: 'One', status: 'ready' }).returning();
  const [part] = await db.insert(segment).values({ lessonId: sitting!.id, position: 0, kind: 'check', title: 'Check', body: '' }).returning();
  for (let number = 0; number < 16; number += 1) {
    const [asked] = await db
      .insert(question)
      .values({ segmentId: part!.id, position: number, kind: 'mcq', prompt: `Question ${number + 1}?`, options: ['wrong', 'right'], correctIndex: 1, explanation: 'Because.' })
      .returning();
    // Each due a little after the one before, all of them before the test begins. The line a lesson's answer writes goes with it, as it would.
    const [card] = await db
      .insert(reviewCard)
      .values({ userId: learner.id, questionId: asked!.id, ...cardValues(newCard(start)), due: at(-600 + number) })
      .returning();
    await db.insert(reviewLog).values({ cardId: card!.id, rating: 'good', interval: 1, efactor: 2.5, reviewedAt: at(-1) });
  }
});

async function reviewAll(now: Date): Promise<number> {
  const queue = await getReviewQueue(learner, now);
  for (const item of queue.due) await gradeReview(learner, { cardId: item.cardId, selectedIndex: 1, responseMs: 9000 }, now);
  return queue.due.length;
}

describe('sixteen questions due at once', () => {
  it('are offered five at a time, the longest overdue first, and the count beside Review says five', async () => {
    const queue = await getReviewQueue(learner, start);
    expect(queue.due.map((item) => item.question.prompt)).toEqual(['Question 1?', 'Question 2?', 'Question 3?', 'Question 4?', 'Question 5?']);
    expect(queue).toMatchObject({ held: 11, nextDueAt: null, total: 16 });
    expect((await getMe(learner, start)).reviewsDue).toBe(5);
  });

  it('say there is nothing more for now once five are done, and when more come', async () => {
    expect(await reviewAll(at(1))).toBe(5);
    const queue = await getReviewQueue(learner, at(2));
    expect(queue).toMatchObject({ due: [], held: 11, nextDueAt: at(61).toISOString() });
    expect((await getMe(learner, at(2))).reviewsDue).toBe(0);
    // Nothing about when the rest are due has changed: they are all still due.
    const db = await getDb();
    const cards = await db.select().from(reviewCard);
    expect(cards.filter((card) => card.due.getTime() <= at(2).getTime())).toHaveLength(11);
  });

  it('offer five more an hour on, then five, then the last one', async () => {
    expect((await getReviewQueue(learner, at(30))).due).toHaveLength(0);
    const next = await getReviewQueue(learner, at(62));
    expect(next.due.map((item) => item.question.prompt)).toEqual(['Question 6?', 'Question 7?', 'Question 8?', 'Question 9?', 'Question 10?']);
    expect(next.held).toBe(6);
    expect(await reviewAll(at(62))).toBe(5);
    expect(await reviewAll(at(63))).toBe(0);
    expect(await reviewAll(at(123))).toBe(5);
    const last = await getReviewQueue(learner, at(184));
    expect(last.due.map((item) => item.question.prompt)).toEqual(['Question 16?']);
    expect(last.held).toBe(0);
  });
});
