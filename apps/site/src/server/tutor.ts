import { buildTutorSystemPrompt, tutorPerDayFor, type TutorRequest } from '@pooplessons/lessons';
import { and, eq } from 'drizzle-orm';
import { tierOf } from './billing';
import { getDb } from './db';
import { course, lesson, segment } from './db/schema';
import { modelFor, type Model } from './llm';
import { guestLimits } from './guests';
import { consumeRateLimit, returnToQuota, takeFromQuota } from './rate-limit';
import type { SignedInUser } from './session';
import { Refused } from './site';

/** A stand-in for the tutor's model, for tests: nothing in a test reaches the network. Null puts the real one back. */
let standIn: Pick<Model, 'complete'> | null = null;
export function useTutorModel(model: Pick<Model, 'complete'> | null): void {
  standIn = model;
}

/** What the tutor said, and how many more questions the account has today: null when it has as many as it likes. */
export interface TutorReply {
  reply: string;
  left: number | null;
}

/**
 * The tutor's reply about one segment. The segment is loaded here from its
 * id, so the page cannot ground the tutor in a text of its own. The tutor is
 * Pro's. Everybody else has a few questions a day to try it with, counted
 * here and set by whoever runs the site. From Fullstack Wolfpack's
 * `server/tutor.ts`.
 */
export async function runTutor(account: SignedInUser, request: TutorRequest): Promise<TutorReply> {
  const perDay = tutorPerDayFor(await tierOf(account.id), account.guest, await guestLimits());
  if (perDay === 0) throw new Refused('pro_only', 'The tutor is part of Pro.', 403);
  const db = await getDb();
  const [found] = await db
    .select({ course: course.title, lessonTitle: lesson.title, segmentTitle: segment.title, segmentBody: segment.body })
    .from(segment)
    .innerJoin(lesson, eq(lesson.id, segment.lessonId))
    .innerJoin(course, eq(course.id, lesson.courseId))
    .where(and(eq(segment.uuid, request.segmentId), eq(course.userId, account.id)))
    .limit(1);
  if (!found) throw new Refused('not_found', 'That part of the lesson is not here.', 404);

  const model = standIn ?? modelFor('tutor');
  if (!model) throw new Refused('no_writer', 'The tutor is not available yet: the site has no model key.', 503);
  if (!(await consumeRateLimit(String(account.id), '/site/tutor/user'))) {
    throw new Refused('slow_down', 'The tutor needs a breather. Ask again in a few minutes.', 429);
  }
  // Counted last, once nothing else can refuse it, and put back if the tutor then says nothing: a question is only
  // spent on an answer.
  const day = `tutor|${account.id}`;
  let left: number | null = null;
  if (perDay !== null) {
    left = await takeFromQuota(day, perDay);
    if (left === null) {
      throw new Refused(
        'tutor_spent',
        account.guest
          ? 'That is today\'s free question for the tutor. Keep your progress under an email address and there are more each day.'
          : 'Those are today\'s free questions for the tutor. There are more tomorrow, and Pro has as many as you like.',
        429,
      );
    }
  }
  try {
    const reply = await model.complete({ system: buildTutorSystemPrompt(found, request.mode), messages: request.messages, maxTokens: 700 });
    return { reply, left };
  } catch (error) {
    console.error('The tutor did not answer.', error);
    if (perDay !== null) await returnToQuota(day).catch(() => undefined);
    throw new Refused('tutor_failed', 'The tutor did not answer. Ask again.', 502);
  }
}
