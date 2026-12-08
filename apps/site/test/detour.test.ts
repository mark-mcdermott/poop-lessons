import type { LessonRequest, LessonWriter } from '@pooplessons/lessons';
import { beforeAll, describe, expect, it } from 'vitest';
import { coursesUnderWay, createCourse, getLessonView, listCourses, startDetour } from '../src/server/courses';
import { getDb } from '../src/server/db';
import { user } from '../src/server/db/schema';
import { completeLesson, getMe, getProgress, submitAnswer } from '../src/server/learning';
import type { SignedInUser } from '../src/server/session';
import { Refused } from '../src/server/site';
import { useWriter } from '../src/server/writer';

// A detour: one short lesson on a term met in the middle of another lesson.
// Against a real Postgres in memory, with a stand-in for the model.

const asked: LessonRequest[] = [];

const writer: LessonWriter = {
  outline: async ({ topic }) => ({
    title: topic,
    blurb: 'About it.',
    lessons: [
      { title: 'One', aim: 'Know one.' },
      { title: 'Two', aim: 'Know two.' },
    ],
  }),
  lesson: async (request) => {
    asked.push(request);
    return {
      title: request.outline[request.position]?.title ?? 'Untitled',
      estMinutes: 3,
      takeaway: 'It.',
      segments: [
        {
          title: 'How',
          type: 'mechanism',
          body: 'A transformer is a kind of [neural network](term "A program made of many small units that learns from examples.") that reads a whole sentence at once.',
          questions: [],
        },
        { title: 'Check', type: 'check', body: '', questions: [{ type: 'mcq', prompt: 'First?', options: ['no', 'yes'], correctIndex: 1, explanation: 'Because.' }] },
      ],
    };
  },
};

async function addUser(email: string): Promise<SignedInUser> {
  const db = await getDb();
  const [row] = await db.insert(user).values({ name: email, email, emailVerified: true }).returning();
  if (!row) throw new Error('no user');
  return { id: row.id, uuid: row.uuid, name: row.name, email: row.email, guest: row.isAnonymous };
}

async function ready(who: SignedInUser, lessonId: string) {
  for (let tries = 0; tries < 50; tries += 1) {
    const view = await getLessonView(who, lessonId);
    if (view.status === 'ready') return view;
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

let reader: SignedInUser;
let other: SignedInUser;
let lessonId: string;

beforeAll(async () => {
  useWriter({ writer, model: 'stand-in' });
  reader = await addUser('detour@example.com');
  other = await addUser('detour-other@example.com');
  const made = await createCourse(reader, { topic: 'How transformers work', difficulty: 'beginner' }, 'free');
  lessonId = made.lessons[0]!.id;
  await ready(reader, lessonId);
});

describe('a quick lesson on a term, and back', () => {
  it('is only for a term the lesson marks, and only for the lesson\'s own reader', async () => {
    expect(await refusal(startDetour(reader, lessonId, { term: 'How to pick locks' }))).toBe('not_found');
    expect(await refusal(startDetour(other, lessonId, { term: 'neural network' }))).toBe('not_found');
  });

  it('writes one short lesson on the term, told where its reader came from', async () => {
    const { lessonId: detourId } = await startDetour(reader, lessonId, { term: 'Neural network' });
    const view = await ready(reader, detourId);
    expect(view).toMatchObject({ detour: true, courseTitle: 'Neural network', lessonsTotal: 1, previousLessonId: null, nextLessonId: null, written: null });
    const request = asked.at(-1)!;
    expect(request.depth).toBe('quick');
    expect(request.outline).toHaveLength(1);
    expect(request.outline[0]!.aim).toContain('How transformers work');
    // The lesson it was taken from is as it was.
    expect((await getLessonView(reader, lessonId)).detour).toBe(false);
  });

  it('gives the same one when the same term is asked for again', async () => {
    const first = await startDetour(reader, lessonId, { term: 'neural network' });
    const again = await startDetour(reader, lessonId, { term: 'NEURAL NETWORK' });
    expect(again.lessonId).toBe(first.lessonId);
  });

  it('is not one of the reader\'s courses, and finishing it finishes none', async () => {
    expect((await listCourses(reader)).map((course) => course.title)).toEqual(['How transformers work']);
    expect(await coursesUnderWay(reader.id)).toBe(1);
    expect((await getMe(reader)).coursesUnderWay).toBe(1);

    const { lessonId: detourId } = await startDetour(reader, lessonId, { term: 'neural network' });
    const view = await ready(reader, detourId);
    const question = view.segments[1]!.questions[0]!;
    await submitAnswer(reader, { questionId: question.id, selectedIndex: 1 });
    const done = await completeLesson(reader, detourId);
    expect(done).toMatchObject({ score: 100, nextLessonId: null, courseFinished: false });
    const progress = await getProgress(reader);
    expect(progress).toMatchObject({ lessonsCompleted: 1, coursesCompleted: 0 });
  });
});
