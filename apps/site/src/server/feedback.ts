import type { FeedbackReport, LessonFeedback, LessonFeedbackRequest } from '@pooplessons/lessons';
import { ADMIN_EMAILS } from 'astro:env/server';
import { and, desc, eq } from 'drizzle-orm';
import { ownedLesson } from './courses';
import { getDb } from './db';
import { course, lesson, lessonFeedback, user } from './db/schema';
import type { SignedInUser } from './session';
import { Refused } from './site';

// What learners think of the lessons. Anybody can give a lesson a thumb up
// or down and a word on why; whoever runs the site can also mark it out of
// ten. It is kept to be read, by people, to find the lessons that fall flat
// and what they have in common. Nothing here changes a lesson by itself.

/** The addresses of whoever runs the site, as ADMIN_EMAILS lists them. */
function adminEmails(): string[] {
  return (ADMIN_EMAILS ?? '')
    .split(',')
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
}

/** Whether an account is one that runs the site. An address has to be confirmed before it can log in, so the address is enough. */
export function isAdmin(account: Pick<SignedInUser, 'email'>): boolean {
  return adminEmails().includes(account.email.toLowerCase());
}

/**
 * Keeps what an account says about one of its lessons. There is one word to
 * a lesson from each account: saying more changes it, and whatever is left
 * out stays as it was. A mark out of ten from anybody else is refused.
 */
export async function saveFeedback(account: SignedInUser, lessonUuid: string, said: LessonFeedbackRequest, now: Date = new Date()): Promise<LessonFeedback> {
  const { lesson: row } = await ownedLesson(account, lessonUuid);
  if (said.rating !== undefined && !isAdmin(account)) throw new Refused('not_allowed', 'Only whoever runs the site marks lessons out of ten.', 403);

  const given = {
    ...(said.helpful !== undefined ? { helpful: said.helpful } : {}),
    ...(said.rating !== undefined ? { rating: said.rating } : {}),
    // An emptied box takes the comment away.
    ...(said.comment !== undefined ? { comment: said.comment || null } : {}),
  };
  if (Object.keys(given).length === 0) throw new Refused('bad_request', 'There was nothing in that to keep.', 400);

  const db = await getDb();
  const [kept] = await db
    .insert(lessonFeedback)
    .values({ userId: account.id, lessonId: row.id, ...given })
    .onConflictDoUpdate({ target: [lessonFeedback.userId, lessonFeedback.lessonId], set: { ...given, updatedAt: now } })
    .returning({ helpful: lessonFeedback.helpful, rating: lessonFeedback.rating, comment: lessonFeedback.comment });
  if (!kept) throw new Error('What was said about a lesson was not kept.');
  return kept;
}

/** The most that is read at once. */
const REPORT_LIMIT = 200;

/** Everything said about the lessons, the latest first. Only for whoever runs the site. */
export async function feedbackReport(account: SignedInUser): Promise<FeedbackReport> {
  if (!isAdmin(account)) throw new Refused('not_found', 'There is nothing here by that name.', 404);
  const db = await getDb();
  const rows = await db
    .select({
      id: lessonFeedback.uuid,
      helpful: lessonFeedback.helpful,
      rating: lessonFeedback.rating,
      comment: lessonFeedback.comment,
      updatedAt: lessonFeedback.updatedAt,
      lessonId: lesson.uuid,
      lessonTitle: lesson.title,
      position: lesson.position,
      model: lesson.model,
      depth: lesson.depth,
      courseTitle: course.title,
      email: user.email,
    })
    .from(lessonFeedback)
    .innerJoin(lesson, eq(lesson.id, lessonFeedback.lessonId))
    .innerJoin(course, eq(course.id, lesson.courseId))
    .innerJoin(user, eq(user.id, lessonFeedback.userId))
    .orderBy(desc(lessonFeedback.updatedAt))
    .limit(REPORT_LIMIT);

  const admins = adminEmails();
  const marks = rows.flatMap((row) => (row.rating === null ? [] : [row.rating]));
  return {
    // Who said it stays on the server: all that goes out is whether it was somebody who runs the site.
    entries: rows.map(({ email, updatedAt, ...row }) => ({ ...row, fromAdmin: admins.includes(email.toLowerCase()), updatedAt: updatedAt.toISOString() })),
    thumbsUp: rows.filter((row) => row.helpful === true).length,
    thumbsDown: rows.filter((row) => row.helpful === false).length,
    averageRating: marks.length > 0 ? Math.round((marks.reduce((sum, mark) => sum + mark, 0) / marks.length) * 10) / 10 : null,
  };
}
