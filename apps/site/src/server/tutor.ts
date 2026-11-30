import { buildTutorSystemPrompt, can, type TutorRequest } from '@pooplessons/lessons';
import { and, eq } from 'drizzle-orm';
import { tierOf } from './billing';
import { getDb } from './db';
import { course, lesson, segment } from './db/schema';
import { modelFor } from './llm';
import { consumeRateLimit } from './rate-limit';
import type { SignedInUser } from './session';
import { Refused } from './site';

/**
 * The tutor's reply about one segment. The segment is loaded here from its
 * id, so the page cannot ground the tutor in a text of its own. It is part of
 * Pro. From Fullstack Wolfpack's `server/tutor.ts`.
 */
export async function runTutor(account: SignedInUser, request: TutorRequest): Promise<string> {
  if (!can(await tierOf(account.id), 'tutor')) throw new Refused('pro_only', 'The tutor is part of Pro.', 403);
  const db = await getDb();
  const [found] = await db
    .select({ course: course.title, lessonTitle: lesson.title, segmentTitle: segment.title, segmentBody: segment.body })
    .from(segment)
    .innerJoin(lesson, eq(lesson.id, segment.lessonId))
    .innerJoin(course, eq(course.id, lesson.courseId))
    .where(and(eq(segment.uuid, request.segmentId), eq(course.userId, account.id)))
    .limit(1);
  if (!found) throw new Refused('not_found', 'That part of the lesson is not here.', 404);

  const model = modelFor('tutor');
  if (!model) throw new Refused('no_writer', 'The tutor is not available yet: the site has no model key.', 503);
  if (!(await consumeRateLimit(String(account.id), '/site/tutor/user'))) {
    throw new Refused('slow_down', 'The tutor needs a breather. Ask again in a few minutes.', 429);
  }
  try {
    return await model.complete({ system: buildTutorSystemPrompt(found, request.mode), messages: request.messages, maxTokens: 700 });
  } catch (error) {
    console.error('The tutor did not answer.', error);
    throw new Refused('tutor_failed', 'The tutor did not answer. Ask again.', 502);
  }
}
