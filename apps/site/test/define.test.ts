import { DEFAULT_GUEST_LIMITS, type LessonWriter } from '@pooplessons/lessons';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCourse, getLessonView, startDetour } from '../src/server/courses';
import { getDb } from '../src/server/db';
import { user } from '../src/server/db/schema';
import { defineInLesson, explainMath, useDefineModel } from '../src/server/define';
import { setGuestLimits } from '../src/server/guests';
import { getMe } from '../src/server/learning';
import type { SignedInUser } from '../src/server/session';
import { Refused } from '../src/server/site';
import { useWriter } from '../src/server/writer';

// Marking any words of a lesson and asking what they mean. Against a real Postgres in memory, with stand-ins for
// the model that writes lessons and the one that says what words mean.

const writer: LessonWriter = {
  outline: async ({ topic }) => ({ title: topic, blurb: 'About it.', lessons: [{ title: 'Collapse', aim: 'Know how one forms.' }] }),
  lesson: async () => ({
    title: 'Collapse',
    estMinutes: 3,
    takeaway: 'It.',
    segments: [
      { title: 'How', type: 'mechanism', body: 'When the fuel runs out, the **core** falls past the [event horizon](term "the edge of no return").\n\n```math\nr_s = 2GM / c²\n```\n\nThat is the radius of the horizon.', questions: [] },
      { title: 'Check', type: 'check', body: '', questions: [{ type: 'mcq', prompt: 'First?', options: ['no', 'yes'], correctIndex: 1, explanation: 'Because.' }] },
    ],
  }),
};

let asked: string[] = [];
let broken = false;
let symbolsSaid = '';

async function addUser(email: string, guest = false): Promise<SignedInUser> {
  const db = await getDb();
  const [row] = await db.insert(user).values({ name: email, email, emailVerified: !guest, isAnonymous: guest }).returning();
  if (!row) throw new Error('no user');
  return { id: row.id, uuid: row.uuid, name: row.name, email: row.email, guest: row.isAnonymous };
}

/** A written lesson of theirs, to look words up in. */
async function lessonOf(who: SignedInUser): Promise<string> {
  const made = await createCourse(who, { topic: `Black holes for ${who.email}`, difficulty: 'beginner' }, 'free');
  const lessonId = made.nextLessonId!;
  for (let tries = 0; tries < 50; tries += 1) {
    if ((await getLessonView(who, lessonId)).status === 'ready') return lessonId;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('The lesson was never written.');
}

async function refusal(work: Promise<unknown>): Promise<string> {
  const error = await work.then(
    () => null,
    (thrown: unknown) => thrown,
  );
  if (!(error instanceof Refused)) throw new Error(`Expected a refusal, got ${String(error)}`);
  return error.code;
}

beforeAll(() => {
  useWriter({ writer, model: 'stand-in' });
  useDefineModel({
    complete: async (request) => {
      if (broken) throw new Error('down');
      asked.push(request.messages.at(-1)!.content);
      if (/each symbol in a formula/.test(request.system ?? '')) return symbolsSaid;
      return 'The **centre** of the star.';
    },
  });
});

afterAll(() => {
  useDefineModel(null);
});

beforeEach(async () => {
  asked = [];
  broken = false;
  symbolsSaid = 'Here you go: {"symbols":[{"symbol":"r_s","means":"the radius of the horizon"},{"symbol":"G","means":"the gravitational constant"}]}';
  await setGuestLimits({ ...DEFAULT_GUEST_LIMITS, open: true, freeDefinesPerDay: 2, guestDefinesPerDay: 1 });
});

describe('looking up words of a lesson', () => {
  it('says what marked words mean, from the passage they are in', async () => {
    const who = await addUser('define@example.com');
    const lessonId = await lessonOf(who);
    expect((await getMe(who)).definesPerDay).toBe(2);
    expect(await defineInLesson(who, lessonId, { text: ' "core," ' })).toEqual({ name: 'core', means: 'The centre of the star.', left: 1 });
    // The model was shown the lesson's own sentence, read as a reader reads it, and the tidied phrase.
    expect(asked[0]).toContain('the core falls past the event horizon');
    expect(asked[0]).toContain('Phrase to explain: core');
  });

  it('will not look up what the lesson does not say, or more than a phrase', async () => {
    const who = await addUser('define-other@example.com');
    const lessonId = await lessonOf(who);
    expect(await refusal(defineInLesson(who, lessonId, { text: 'stock market' }))).toBe('not_found');
    expect(await refusal(defineInLesson(who, lessonId, { text: 'When the fuel runs out, the core falls past the event' }))).toBe('invalid');
    expect(await refusal(defineInLesson(who, lessonId, { text: '   ' }))).toBe('invalid');
    expect(asked).toHaveLength(0);
  });

  it("is about the asker's own lessons and nobody else's", async () => {
    const owner = await addUser('define-owner@example.com');
    const other = await addUser('define-nosy@example.com');
    const lessonId = await lessonOf(owner);
    expect(await refusal(defineInLesson(other, lessonId, { text: 'core' }))).toBe('not_found');
  });

  it('counts a day down and then says it is spent, and spends nothing on a look-up that fails', async () => {
    const who = await addUser('define-count@example.com');
    const lessonId = await lessonOf(who);
    broken = true;
    expect(await refusal(defineInLesson(who, lessonId, { text: 'core' }))).toBe('define_failed');
    broken = false;
    expect((await defineInLesson(who, lessonId, { text: 'core' })).left).toBe(1);
    expect((await defineInLesson(who, lessonId, { text: 'fuel' })).left).toBe(0);
    expect(await refusal(defineInLesson(who, lessonId, { text: 'core' }))).toBe('define_spent');
    expect(asked).toHaveLength(2);
  });

  it('gives a guest fewer', async () => {
    const guest = await addUser('guest-define@guests.invalid', true);
    const lessonId = await lessonOf(guest);
    expect((await getMe(guest)).definesPerDay).toBe(1);
    expect((await defineInLesson(guest, lessonId, { text: 'core' })).left).toBe(0);
    expect(await refusal(defineInLesson(guest, lessonId, { text: 'fuel' }))).toBe('define_spent');
  });

  it('lets a short lesson be had on any words of the lesson, marked by its writer or not', async () => {
    const who = await addUser('define-detour@example.com');
    const lessonId = await lessonOf(who);
    expect((await startDetour(who, lessonId, { term: 'core' })).lessonId).toBeTruthy();
    expect((await startDetour(who, lessonId, { term: 'event horizon' })).lessonId).toBeTruthy();
    expect(await refusal(startDetour(who, lessonId, { term: 'stock market' }))).toBe('not_found');
  });

  it("says what a formula's symbols stand for, counted with the day's look-ups", async () => {
    const who = await addUser('define-math@example.com');
    const lessonId = await lessonOf(who);
    expect(await explainMath(who, lessonId, { math: ' r_s = 2GM / c² ' })).toEqual({
      symbols: [
        { symbol: 'r_s', means: 'the radius of the horizon' },
        { symbol: 'G', means: 'the gravitational constant' },
      ],
      left: 1,
    });
    // The model was shown what the lesson says round the formula.
    expect(asked[0]).toContain('That is the radius of the horizon.');
    expect((await defineInLesson(who, lessonId, { text: 'core' })).left).toBe(0);
    expect(await refusal(explainMath(who, lessonId, { math: 'r_s = 2GM / c²' }))).toBe('define_spent');
  });

  it('will not explain a formula the lesson does not have, and spends nothing on an answer it cannot read', async () => {
    const who = await addUser('define-math-other@example.com');
    const lessonId = await lessonOf(who);
    expect(await refusal(explainMath(who, lessonId, { math: 'E = mc²' }))).toBe('not_found');
    symbolsSaid = 'I would rather not.';
    expect(await refusal(explainMath(who, lessonId, { math: 'r_s = 2GM / c²' }))).toBe('define_failed');
    symbolsSaid = '{"symbols":[{"symbol":"c","means":"the speed of light"}]}';
    expect((await explainMath(who, lessonId, { math: 'r_s = 2GM / c²' })).left).toBe(1);
  });
});
