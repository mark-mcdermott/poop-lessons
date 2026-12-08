import { DEFAULT_GUEST_LIMITS, type LessonWriter } from '@pooplessons/lessons';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createCourse, getLessonView } from '../src/server/courses';
import { getDb } from '../src/server/db';
import { rateLimit, subscription, user } from '../src/server/db/schema';
import { setGuestLimits } from '../src/server/guests';
import { getMe } from '../src/server/learning';
import type { SignedInUser } from '../src/server/session';
import { Refused } from '../src/server/site';
import { runTutor, useTutorModel } from '../src/server/tutor';
import { useWriter } from '../src/server/writer';

// The tutor is Pro's, and everybody else has a few questions a day to try it
// with. These run against a real Postgres in memory, with stand-ins for the
// model that writes lessons and for the tutor's own.

const writer: LessonWriter = {
  outline: async ({ topic }) => ({ title: topic, blurb: 'About it.', lessons: [{ title: 'One', aim: 'Know one.' }] }),
  lesson: async () => ({
    title: 'One',
    estMinutes: 3,
    takeaway: 'It.',
    segments: [
      { title: 'How', type: 'mechanism', body: 'The idea, shown.', questions: [] },
      { title: 'Check', type: 'check', body: '', questions: [{ type: 'mcq', prompt: 'First?', options: ['no', 'yes'], correctIndex: 1, explanation: 'Because.' }] },
    ],
  }),
};

let answers = 0;
let broken = false;

async function addUser(email: string, guest = false): Promise<SignedInUser> {
  const db = await getDb();
  const [row] = await db.insert(user).values({ name: email, email, emailVerified: !guest, isAnonymous: guest }).returning();
  if (!row) throw new Error('no user');
  return { id: row.id, uuid: row.uuid, name: row.name, email: row.email, guest: row.isAnonymous };
}

/** The first part of a lesson of theirs, to ask the tutor about. */
async function partOf(who: SignedInUser): Promise<string> {
  const made = await createCourse(who, { topic: `Tides for ${who.email}`, difficulty: 'beginner' }, 'free');
  const lessonId = made.nextLessonId!;
  for (let tries = 0; tries < 50; tries += 1) {
    const view = await getLessonView(who, lessonId);
    if (view.status === 'ready') return view.segments[0]!.id;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error('The lesson was never written.');
}

const ask = (who: SignedInUser, segmentId: string) => runTutor(who, { segmentId, mode: 'chat', messages: [{ role: 'user', content: 'Why?' }] });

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
  useTutorModel({
    complete: async () => {
      if (broken) throw new Error('down');
      answers += 1;
      return 'Because of the moon.';
    },
  });
});

afterAll(() => {
  useTutorModel(null);
});

beforeEach(async () => {
  answers = 0;
  broken = false;
  await setGuestLimits({ ...DEFAULT_GUEST_LIMITS, open: true });
});

describe('free questions for the tutor', () => {
  it('gives a free account its questions for the day, counts them down, and then says they are gone', async () => {
    const who = await addUser('free@example.com');
    const part = await partOf(who);
    expect((await getMe(who)).tutorPerDay).toBe(3);
    expect(await ask(who, part)).toEqual({ reply: 'Because of the moon.', left: 2 });
    expect((await ask(who, part)).left).toBe(1);
    expect((await ask(who, part)).left).toBe(0);
    expect(await refusal(ask(who, part))).toBe('tutor_spent');
    // The fourth question never reached the model: nothing was spent on it.
    expect(answers).toBe(3);
  });

  it('gives a guest fewer', async () => {
    const guest = await addUser('guest-tutor@guests.invalid', true);
    const part = await partOf(guest);
    expect((await getMe(guest)).tutorPerDay).toBe(1);
    expect((await ask(guest, part)).left).toBe(0);
    expect(await refusal(ask(guest, part))).toBe('tutor_spent');
  });

  it('never counts against Pro', async () => {
    const pro = await addUser('pro-tutor@example.com');
    const db = await getDb();
    await db.insert(subscription).values({ userId: pro.id, status: 'active' });
    const part = await partOf(pro);
    expect((await getMe(pro)).tutorPerDay).toBeNull();
    for (let n = 0; n < 5; n += 1) expect((await ask(pro, part)).left).toBeNull();
  });

  it('keeps the tutor for Pro alone when the number is set to none', async () => {
    await setGuestLimits({ ...DEFAULT_GUEST_LIMITS, open: true, freeTutorPerDay: 0 });
    const who = await addUser('none@example.com');
    const part = await partOf(who);
    expect((await getMe(who)).tutorPerDay).toBe(0);
    expect(await refusal(ask(who, part))).toBe('pro_only');
    expect(answers).toBe(0);
  });

  it('gives a question back when the tutor does not answer', async () => {
    const who = await addUser('unlucky@example.com');
    const part = await partOf(who);
    broken = true;
    expect(await refusal(ask(who, part))).toBe('tutor_failed');
    broken = false;
    // All three are still there.
    expect((await ask(who, part)).left).toBe(2);
  });

  it('will not answer about a part of somebody else\'s lesson, and does not count the try', async () => {
    const owner = await addUser('owner@example.com');
    const nosy = await addUser('nosy@example.com');
    const part = await partOf(owner);
    expect(await refusal(ask(nosy, part))).toBe('not_found');
    const db = await getDb();
    const rows = await db.select({ key: rateLimit.key }).from(rateLimit);
    expect(rows.some((row) => row.key.startsWith(`tutor|${nosy.id}|`))).toBe(false);
  });
});
