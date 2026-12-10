// Putting a course that `pnpm sample:course` wrote into the account of whoever runs the site, so it can be taken
// on the site like one started there. It is for trying the lessons properly: reading them as they are shown,
// answering, being marked. Nobody else may do it, since it is a course that no limit counted and no model was
// asked for here.

import { importSampleRequestSchema, subjectOf } from '@pooplessons/lessons';
import { eq } from 'drizzle-orm';
import { isAdmin } from './admin';
import { saveLesson } from './courses';
import { getDb } from './db';
import { course, lesson } from './db/schema';
import type { SignedInUser } from './session';
import { Refused } from './site';

export interface ImportedCourse {
  id: string;
  title: string;
  /** How many of its lessons came written. The rest are written when they are reached, as on any course. */
  written: number;
  lessons: number;
  /** The first lesson, to open it by. */
  firstLessonId: string | null;
}

/** One sampled course, saved whole under the account: the plan, and every lesson that came with it, ready to read. */
export async function importSampledCourse(account: SignedInUser, given: unknown): Promise<ImportedCourse> {
  // Anybody else is told there is nothing here, as with the rest of what only the site's owner may do.
  if (!isAdmin(account)) throw new Refused('not_found', 'There is nothing here by that name.', 404);
  const parsed = importSampleRequestSchema.safeParse(given);
  if (!parsed.success) throw new Refused('invalid', 'That is not a course from pnpm sample:course.', 422);
  const { topic, course: sampled } = parsed.data;
  const plan = sampled.outline;

  const db = await getDb();
  const [saved] = await db
    .insert(course)
    .values({
      userId: account.id,
      topic,
      title: plan.title,
      blurb: plan.blurb,
      scope: plan.scope || null,
      subject: plan.subject ?? subjectOf(topic, plan.title),
      depth: sampled.depth,
      difficulty: sampled.difficulty,
      model: sampled.model,
    })
    .returning();
  if (!saved) throw new Error('The course was not saved.');
  const rows = await db
    .insert(lesson)
    .values(plan.lessons.map((entry, position) => ({ courseId: saved.id, position, title: entry.title, aim: entry.aim })))
    .returning({ id: lesson.id, uuid: lesson.uuid, position: lesson.position });

  let written = 0;
  for (const row of rows) {
    const text = sampled.lessons[row.position];
    if (!text) continue;
    await saveLesson(row.id, text);
    await db
      .update(lesson)
      .set({ status: 'ready', takeaway: text.takeaway, estMinutes: Math.min(text.estMinutes, 10), difficulty: sampled.difficulty, depth: sampled.depth, model: sampled.model })
      .where(eq(lesson.id, row.id));
    written += 1;
  }
  return { id: saved.uuid, title: saved.title, written, lessons: rows.length, firstLessonId: rows.find((row) => row.position === 0)?.uuid ?? null };
}
