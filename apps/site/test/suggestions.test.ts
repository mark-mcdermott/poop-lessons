import { parseSuggestions, type Studied } from '@pooplessons/lessons';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { getDb } from '../src/server/db';
import { course, lesson, lessonProgress, suggestion, user } from '../src/server/db/schema';
import type { SignedInUser } from '../src/server/session';
import { followUpsFor, suggestionsFor, useFollower, useSuggester } from '../src/server/suggestions';

// What is offered beside the box a topic goes in, against a real Postgres in
// memory. A stand-in is in the model's place and counts how often it is asked.

let learner: SignedInUser;
let newcomer: SignedInUser;
let asked: Studied[][] = [];
let says: string[] | Error | null = ['Chord substitutions', 'Modal jazz', 'Subtractive synthesis', 'Bebop history', 'Ear training'];

async function addUser(email: string): Promise<SignedInUser> {
  const db = await getDb();
  const [row] = await db.insert(user).values({ name: email, email, emailVerified: true }).returning();
  if (!row) throw new Error('no user');
  return { id: row.id, uuid: row.uuid, name: row.name, email: row.email, guest: row.isAnonymous };
}

/** A course of four lessons with this many of them finished. */
async function addCourse(who: SignedInUser, title: string, finished: number): Promise<number> {
  const db = await getDb();
  const [made] = await db.insert(course).values({ userId: who.id, topic: title.toLowerCase(), title }).returning();
  if (!made) throw new Error('no course');
  const lessons = await db
    .insert(lesson)
    .values([0, 1, 2, 3].map((position) => ({ courseId: made.id, position, title: `${title} ${position + 1}` })))
    .returning();
  for (const done of lessons.filter((one) => one.position < finished)) await db.insert(lessonProgress).values({ userId: who.id, lessonId: done.id, score: 100 });
  return made.id;
}

const day = new Date('2026-12-04T15:00:00Z');
const kinds = (offered: { kind: string }[]) => offered.map((one) => one.kind).join(' ');

beforeAll(async () => {
  useSuggester(async (courses) => {
    asked.push(courses);
    if (says instanceof Error) throw says;
    return says && { topics: says, model: 'stand-in' };
  });
  learner = await addUser('learner@example.com');
  newcomer = await addUser('newcomer@example.com');
});

afterEach(() => {
  asked = [];
});

describe('topics offered beside the box', () => {
  it("are the front page's for somebody who has studied nothing, and no model is asked", async () => {
    const offered = await suggestionsFor(newcomer, day);
    expect(offered.map((one) => one.topic)).toContain('Sound design');
    expect(offered).toHaveLength(6);
    expect(asked).toHaveLength(0);
  });

  it('are four from what was studied and two from nowhere near, and a model is told how far each course got', async () => {
    await addCourse(learner, 'Jazz theory', 4);
    await addCourse(learner, 'Sound design', 1);
    const offered = await suggestionsFor(learner, day);
    expect(kinds(offered)).toBe('related related wildcard related related wildcard');
    expect(offered.filter((one) => one.kind === 'related').map((one) => one.topic)).toEqual(['Chord substitutions', 'Modal jazz', 'Subtractive synthesis', 'Bebop history']);
    expect(asked).toHaveLength(1);
    expect(asked[0]).toEqual(
      expect.arrayContaining([
        { topic: 'jazz theory', title: 'Jazz theory', lessonsTotal: 4, lessonsCompleted: 4 },
        { topic: 'sound design', title: 'Sound design', lessonsTotal: 4, lessonsCompleted: 1 },
      ]),
    );
  });

  it('are kept: the next visit asks no model, and has the same few from nowhere near all day', async () => {
    const morning = await suggestionsFor(learner, day);
    const evening = await suggestionsFor(learner, new Date('2026-12-04T23:00:00Z'));
    expect(evening).toEqual(morning);
    expect(asked).toHaveLength(0);
    const far = (offered: typeof morning) => offered.filter((one) => one.kind === 'wildcard').map((one) => one.topic);
    const days = new Set<string>();
    for (const plus of [1, 2, 3, 4, 5, 6]) days.add(far(await suggestionsFor(learner, new Date(day.getTime() + plus * 86_400_000))).join('|'));
    expect(days.size).toBeGreaterThan(1);
    expect(asked).toHaveLength(0);
  });

  it('are asked for again when a course is finished or started, and not for a lesson part way', async () => {
    const db = await getDb();
    const [sound] = await db.select().from(course).where(eq(course.title, 'Sound design'));
    const lessons = await db.select().from(lesson).where(eq(lesson.courseId, sound!.id));
    const second = lessons.find((one) => one.position === 1)!;
    await db.insert(lessonProgress).values({ userId: learner.id, lessonId: second.id, score: 100 });
    await suggestionsFor(learner, day);
    expect(asked).toHaveLength(0);

    for (const left of lessons.filter((one) => one.position > 1)) await db.insert(lessonProgress).values({ userId: learner.id, lessonId: left.id, score: 100 });
    says = ['FM synthesis', 'Mixing basics', 'Modal jazz', 'Ear training'];
    const offered = await suggestionsFor(learner, day);
    expect(asked).toHaveLength(1);
    expect(offered[0]).toEqual({ topic: 'FM synthesis', kind: 'related' });

    await addCourse(learner, 'Knitting', 0);
    await suggestionsFor(learner, day);
    expect(asked).toHaveLength(2);
  });

  it('are all from nowhere near when the model fails, and it is left alone for an hour', async () => {
    says = new Error('The model is down.');
    await addCourse(learner, 'The Roman Republic', 2);
    const offered = await suggestionsFor(learner, day);
    expect(kinds(offered)).toBe('wildcard wildcard wildcard wildcard wildcard wildcard');
    // What was studied is never offered, even from nowhere near.
    expect(offered.map((one) => one.topic)).not.toContain('The Roman Republic');
    expect(asked).toHaveLength(1);

    await suggestionsFor(learner, new Date(day.getTime() + 20 * 60_000));
    expect(asked).toHaveLength(1);

    says = ['Roman emperors', 'Latin basics', 'Modal jazz', 'FM synthesis'];
    const later = await suggestionsFor(learner, new Date(day.getTime() + 61 * 60_000));
    expect(asked).toHaveLength(2);
    expect(kinds(later)).toBe('related related wildcard related related wildcard');
  });

  it('are all from nowhere near when the site has no model, and belong to one account only', async () => {
    says = null;
    await addCourse(newcomer, 'Bread baking', 4);
    expect(kinds(await suggestionsFor(newcomer, day))).toBe('wildcard wildcard wildcard wildcard wildcard wildcard');
    const db = await getDb();
    const rows = await db.select().from(suggestion);
    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row.userId === learner.id)?.topics).toEqual(['Roman emperors', 'Latin basics', 'Modal jazz', 'FM synthesis']);
  });
});

describe('what to study after a course', () => {
  let asks = 0;
  let follows: string[] | Error | null = ['Jazz harmony', 'Jazz Theory', 'Bebop history', 'Knitting', 'Chord voicings', 'Modal jazz'];
  let finisher: SignedInUser;
  let jazz: string;
  let bread: string;

  const uuidOf = async (id: number) => {
    const db = await getDb();
    const [row] = await db.select({ uuid: course.uuid }).from(course).where(eq(course.id, id));
    return row!.uuid;
  };

  beforeAll(async () => {
    useFollower(async (finished, studied) => {
      asks += 1;
      if (follows instanceof Error) throw follows;
      // As the real one does: what it says is read against what has been studied before it is given back.
      return follows && parseSuggestions({ topics: follows }, studied).filter((topic) => topic !== finished.title);
    });
    finisher = await addUser('finisher@example.com');
    jazz = await uuidOf(await addCourse(finisher, 'Jazz theory', 4));
    bread = await uuidOf(await addCourse(finisher, 'Bread baking', 2));
    await addCourse(finisher, 'Knitting', 1);
  });

  it('is three topics that follow from it, without the course itself or anything else studied', async () => {
    expect(await followUpsFor(finisher, jazz)).toEqual(['Jazz harmony', 'Bebop history', 'Chord voicings']);
    expect(asks).toBe(1);
  });

  it('is asked of a model once, and kept with the course', async () => {
    expect(await followUpsFor(finisher, jazz)).toEqual(['Jazz harmony', 'Bebop history', 'Chord voicings']);
    expect(asks).toBe(1);
  });

  it('leaves out what has been studied since, and brings up the next in its place', async () => {
    await addCourse(finisher, 'Bebop history', 0);
    expect(await followUpsFor(finisher, jazz)).toEqual(['Jazz harmony', 'Chord voicings', 'Modal jazz']);
    expect(asks).toBe(1);
  });

  it('is nothing for a course still under way, and nobody is asked', async () => {
    expect(await followUpsFor(finisher, bread)).toEqual([]);
    expect(asks).toBe(1);
  });

  it("is refused for somebody else's course", async () => {
    await expect(followUpsFor(learner, jazz)).rejects.toMatchObject({ code: 'not_found' });
  });

  it('is nothing when the model fails or there is none, and is tried again the next time', async () => {
    const db = await getDb();
    const [row] = await db.select().from(course).where(eq(course.uuid, bread));
    const lessons = await db.select().from(lesson).where(eq(lesson.courseId, row!.id));
    for (const left of lessons.filter((one) => one.position >= 2)) await db.insert(lessonProgress).values({ userId: finisher.id, lessonId: left.id, score: 100 });
    follows = new Error('The model is down.');
    expect(await followUpsFor(finisher, bread)).toEqual([]);
    follows = null;
    expect(await followUpsFor(finisher, bread)).toEqual([]);
    follows = ['Sourdough starters', 'Pizza dough'];
    expect(await followUpsFor(finisher, bread)).toEqual(['Sourdough starters', 'Pizza dough']);
    expect(asks).toBe(4);
  });
});
