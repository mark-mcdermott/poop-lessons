import { LIST_LIMIT, type KeepForLaterRequest, type ListEntry } from '@pooplessons/lessons';
import { and, desc, eq, isNotNull, sql } from 'drizzle-orm';
import { ownedLesson } from './courses';
import { getDb } from './db';
import { course, lesson, lessonProgress, listItem } from './db/schema';
import type { SignedInUser } from './session';
import { Refused } from './site';

// What a learner has put by for another day: topics to make a course of, and
// lessons to go through again. It costs nothing to keep: a topic is only
// words until a course is started from it, and a lesson kept is one already
// written.

/** Everything on an account's list, the latest kept first. */
export async function listFor(account: SignedInUser): Promise<ListEntry[]> {
  const db = await getDb();
  const rows = await db
    .select({ item: listItem, lessonUuid: lesson.uuid, lessonTitle: lesson.title, courseTitle: course.title })
    .from(listItem)
    .leftJoin(lesson, eq(lesson.id, listItem.lessonId))
    .leftJoin(course, eq(course.id, lesson.courseId))
    .where(eq(listItem.userId, account.id))
    .orderBy(desc(listItem.createdAt), desc(listItem.id));
  return rows.map(({ item, lessonUuid, lessonTitle, courseTitle }) => ({
    id: item.uuid,
    topic: item.topic,
    note: item.note,
    lesson: lessonUuid ? { id: lessonUuid, title: lessonTitle ?? '', courseTitle: courseTitle ?? '' } : null,
    keptAt: item.createdAt.toISOString(),
  }));
}

/** The same topic, however it was capitalized or spaced. */
const sameTopic = (topic: string) => sql`lower(${listItem.topic}) = ${topic.trim().toLowerCase()}`;

/**
 * Puts a topic or a lesson on the list. Keeping what is already there
 * changes nothing and is not an error: the button that keeps a thing does
 * not know whether it was kept before.
 */
export async function keepForLater(account: SignedInUser, request: KeepForLaterRequest): Promise<{ kept: true }> {
  const db = await getDb();
  if ('lessonId' in request) {
    const { lesson: row } = await ownedLesson(account, request.lessonId);
    // Only a lesson that has been read to its end can be come back to. One that has not is simply the next lesson.
    const [done] = await db.select({ id: lessonProgress.id }).from(lessonProgress).where(and(eq(lessonProgress.userId, account.id), eq(lessonProgress.lessonId, row.id))).limit(1);
    if (!done) throw new Refused('not_finished', 'Finish the lesson first, then it can go on your list.', 409);
    await roomFor(account.id);
    await db.insert(listItem).values({ userId: account.id, lessonId: row.id }).onConflictDoNothing({ target: [listItem.userId, listItem.lessonId] });
    return { kept: true };
  }
  const [already] = await db.select({ id: listItem.id }).from(listItem).where(and(eq(listItem.userId, account.id), sameTopic(request.topic))).limit(1);
  if (already) return { kept: true };
  await roomFor(account.id);
  await db.insert(listItem).values({ userId: account.id, topic: request.topic.trim(), note: request.note?.trim() || null });
  return { kept: true };
}

async function roomFor(userId: number): Promise<void> {
  const db = await getDb();
  if ((await db.$count(listItem, eq(listItem.userId, userId))) >= LIST_LIMIT) {
    throw new Refused('list_full', `Your list has ${LIST_LIMIT} things on it, which is as many as it holds. Take one off to add another.`, 409);
  }
}

/** Takes one thing off the list. Taking off what is not there is not an error either. */
export async function dropFromList(account: SignedInUser, itemUuid: string): Promise<{ dropped: true }> {
  const db = await getDb();
  await db.delete(listItem).where(and(eq(listItem.userId, account.id), eq(listItem.uuid, itemUuid)));
  return { dropped: true };
}

/** A course was started on a topic: it is no longer for later. */
export async function topicStarted(userId: number, topic: string): Promise<void> {
  const db = await getDb();
  await db.delete(listItem).where(and(eq(listItem.userId, userId), isNotNull(listItem.topic), sameTopic(topic)));
}

/** A lesson that was kept to come back to has been read through again: it has been come back to. */
export async function lessonReadAgain(userId: number, lessonId: number): Promise<void> {
  const db = await getDb();
  await db.delete(listItem).where(and(eq(listItem.userId, userId), eq(listItem.lessonId, lessonId)));
}

/** Whether a lesson is on its reader's list. */
export async function isListed(userId: number, lessonId: number): Promise<boolean> {
  const db = await getDb();
  const [found] = await db.select({ id: listItem.id }).from(listItem).where(and(eq(listItem.userId, userId), eq(listItem.lessonId, lessonId))).limit(1);
  return found !== undefined;
}
