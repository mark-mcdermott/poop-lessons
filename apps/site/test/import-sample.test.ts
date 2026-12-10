import type { SampledCourse } from '@pooplessons/lessons';
import { beforeAll, describe, expect, it } from 'vitest';
import { getLessonView, listCourses } from '../src/server/courses';
import { getDb } from '../src/server/db';
import { user } from '../src/server/db/schema';
import { submitAnswer } from '../src/server/learning';
import { importSampledCourse } from '../src/server/samples';
import type { SignedInUser } from '../src/server/session';
import { Refused } from '../src/server/site';

// Putting a course written by `pnpm sample:course` into the account of whoever runs the site.
// Against a real Postgres in memory. No model is asked for anything.

const lessonOf = (title: string) => ({
  title,
  estMinutes: 4,
  takeaway: `What ${title} leaves you with.`,
  segments: [
    { title: 'How', type: 'mechanism' as const, body: 'Gravity bends the path of light.', questions: [] },
    { title: 'Check', type: 'check' as const, body: '', questions: [{ type: 'mcq' as const, prompt: 'Does it?', options: ['no', 'yes'], correctIndex: 1, explanation: 'It does.' }] },
  ],
});

const sampled: SampledCourse = {
  difficulty: 'advanced',
  depth: 'deep',
  model: 'claude-sonnet-5-5',
  outline: {
    title: 'Black holes, properly',
    blurb: 'From collapse to horizon.',
    lessons: [
      { title: 'Collapse', aim: 'Know how one forms.' },
      { title: 'The horizon', aim: 'Know what the horizon is.' },
      { title: 'Evaporation', aim: 'Know why they shrink.' },
    ],
  },
  // The last lesson did not come back when the sample was written.
  lessons: [lessonOf('Collapse'), lessonOf('The horizon'), null],
};

async function addUser(email: string): Promise<SignedInUser> {
  const db = await getDb();
  const [row] = await db.insert(user).values({ name: email, email, emailVerified: true }).returning();
  if (!row) throw new Error('no user');
  return { id: row.id, uuid: row.uuid, name: row.name, email: row.email, guest: row.isAnonymous };
}

describe('loading a sampled course', () => {
  let boss: SignedInUser;
  let learner: SignedInUser;

  beforeAll(async () => {
    // The tests' settings name this address as one that runs the site.
    boss = await addUser('boss@example.com');
    learner = await addUser('learner@example.com');
  });

  it('is there for nobody but whoever runs the site', async () => {
    const refused = await importSampledCourse(learner, { topic: 'How black holes work', course: sampled }).catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(Refused);
    expect((refused as Refused).status).toBe(404);
    expect(await listCourses(learner)).toHaveLength(0);
  });

  it('turns away what is not a sampled course', async () => {
    const refused = await importSampledCourse(boss, { topic: 'How black holes work', course: { ...sampled, depth: 'bottomless' } }).catch((error: unknown) => error);
    expect((refused as Refused).status).toBe(422);
    expect(await listCourses(boss)).toHaveLength(0);
  });

  it('saves the plan and every lesson that came with it, ready to take', async () => {
    const made = await importSampledCourse(boss, { topic: 'How black holes work', course: sampled });
    expect(made).toMatchObject({ title: 'Black holes, properly', written: 2, lessons: 3 });

    const [mine] = await listCourses(boss);
    expect(mine).toMatchObject({ title: 'Black holes, properly', difficulty: 'advanced', lessonsTotal: 3 });

    // The first lesson is read with no model there to write it, and its question is marked like any other.
    const first = await getLessonView(boss, made.firstLessonId!);
    expect(first.status).toBe('ready');
    expect(first.written).toMatchObject({ difficulty: 'advanced', depth: 'deep', topic: 'How black holes work' });
    expect(first.segments.map((part) => part.title)).toEqual(['How', 'Check']);
    const asked = first.segments[1]!.questions[0]!;
    const marked = await submitAnswer(boss, { questionId: asked.id, selectedIndex: 1 });
    expect(marked.correct).toBe(true);
  });
});
