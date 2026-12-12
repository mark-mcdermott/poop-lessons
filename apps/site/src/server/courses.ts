import {
  formatOf,
  accuracyPct,
  courseProgressPct,
  DEFAULT_DEPTH,
  courseLimitFor,
  passageRound,
  withoutQuestions,
  FREE_COURSE_LIMIT,
  subjectOf,
  mayStartCourse,
  PACING_WINDOW,
  pacingNote,
  recommendDifficulty,
  TopicRefused,
  UNSCORED_KINDS,
  type AnswerResult,
  type Appeal,
  type CourseSummary,
  type CourseView,
  type CreateCourseRequest,
  type DetourRequest,
  type RestartCourseRequest,
  type Depth,
  type Difficulty,
  type GeneratedLesson,
  type LessonSummary,
  type LessonView,
  type LessonWait,
  type Tier,
  unitsFor,
  type Units,
} from '@pooplessons/lessons';
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, notExists, or, sql } from 'drizzle-orm';
import { isAdmin } from './admin';
import { getDb } from './db';
import { withFoundPictures } from './pictures';
import { sceneForLesson } from './scenes';
import { chooseTimeZone } from './rewards';
import { attempt, course, learner, lesson, lessonFeedback, lessonProgress, question, segment, lessonPlace, user } from './db/schema';
import { isListed, topicStarted } from './list';
import { consumeRateLimit } from './rate-limit';
import type { SignedInUser } from './session';
import { afterResponse, Refused } from './site';
import { tierOf } from './billing';
import { guestLimits, spendForGuest } from './guests';
import { getWriter } from './writer';

// Courses and the writing of their lessons. A course is planned when it is
// asked for: a title and an aim for each lesson, and nothing more. A lesson's
// text is written when its learner is about to reach it, which is when the
// course is made (for the first) and when the lesson before is finished.

/** A lesson that has been "being written" for this long was abandoned, and may be taken up again. */
const WRITING_TIMEOUT_MS = 3 * 60 * 1000;

const NOT_FOUND = () => new Refused('not_found', 'There is nothing here by that name.', 404);

type CourseRow = typeof course.$inferSelect;
type LessonRow = typeof lesson.$inferSelect;

// ---- Reading -----------------------------------------------------------------

function summarise(row: CourseRow, lessons: LessonRow[], scores: Map<number, number>): CourseView {
  const ordered = [...lessons].sort((a, b) => a.position - b.position);
  const summaries: LessonSummary[] = ordered.map((entry, index) => {
    const before = ordered[index - 1];
    return {
      id: entry.uuid,
      position: entry.position,
      title: entry.title,
      aim: entry.aim,
      status: entry.status,
      estMinutes: entry.estMinutes,
      completed: scores.has(entry.id),
      score: scores.get(entry.id) ?? null,
      locked: before !== undefined && !scores.has(before.id),
    };
  });
  const completed = summaries.filter((entry) => entry.completed).length;
  return {
    id: row.uuid,
    topic: row.topic,
    title: row.title,
    blurb: row.blurb,
    scope: row.scope,
    difficulty: row.difficulty,
    lessonsTotal: summaries.length,
    subject: row.subject ?? subjectOf(row.topic, row.title),
    lessonsCompleted: completed,
    progressPct: courseProgressPct(completed, summaries.length),
    nextLessonId: summaries.find((entry) => !entry.completed)?.id ?? null,
    nextLessonTitle: summaries.find((entry) => !entry.completed)?.title ?? null,
    updatedAt: row.updatedAt.toISOString(),
    lessons: summaries,
  };
}

/** Every course of an account with its lessons, the most lately touched first. */
async function loadCourses(userId: number, only?: string): Promise<CourseView[]> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(course)
    // A detour is not one of somebody's courses: it is found when asked for by name and never listed or counted with them.
    .where(only ? and(eq(course.userId, userId), eq(course.uuid, only)) : and(eq(course.userId, userId), eq(course.detour, false)))
    .orderBy(desc(course.updatedAt), desc(course.id));
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);
  const lessons = await db.select().from(lesson).where(inArray(lesson.courseId, ids));
  const done = await db
    .select({ lessonId: lessonProgress.lessonId, score: lessonProgress.score })
    .from(lessonProgress)
    .innerJoin(lesson, eq(lesson.id, lessonProgress.lessonId))
    .where(and(eq(lessonProgress.userId, userId), inArray(lesson.courseId, ids)));
  const scores = new Map(done.map((entry) => [entry.lessonId, entry.score]));
  return rows.map((row) =>
    summarise(
      row,
      lessons.filter((entry) => entry.courseId === row.id),
      scores,
    ),
  );
}

export async function listCourses(account: SignedInUser): Promise<CourseSummary[]> {
  return (await loadCourses(account.id)).map(({ lessons: _lessons, ...summary }) => summary);
}

export async function getCourse(account: SignedInUser, courseUuid: string): Promise<CourseView> {
  const [found] = await loadCourses(account.id, courseUuid);
  if (!found) throw NOT_FOUND();
  return found;
}

/** How many of an account's courses are not finished. It is what the free plan limits. */
export async function coursesUnderWay(userId: number): Promise<number> {
  return (await loadCourses(userId)).filter((entry) => entry.lessonsCompleted < entry.lessonsTotal).length;
}

export async function deleteCourse(account: SignedInUser, courseUuid: string): Promise<void> {
  const db = await getDb();
  const gone = await db
    .delete(course)
    .where(and(eq(course.userId, account.id), eq(course.uuid, courseUuid)))
    .returning({ id: course.id });
  if (gone.length === 0) throw NOT_FOUND();
}

// ---- Starting a course -----------------------------------------------------------

/**
 * Plans a course on a topic and begins writing its first lesson. The plan is
 * waited for, because without it there is no course to show; the lesson is
 * not, and the page asks after it.
 */
export async function createCourse(
  account: SignedInUser,
  request: CreateCourseRequest,
  tier: Tier,
  /** A name for where the request came from, for counting a guest's courses by. */
  address: string | null = null,
  /** The course this one takes the place of, when a course is being started again another way. It is removed once the new one is planned. */
  replacing: typeof course.$inferSelect | null = null,
): Promise<CourseView> {
  if (!getWriter()) throw new Refused('no_writer', 'Lessons cannot be written yet: the site has no model key.', 503);
  // A guest who has not bought Pro is held to the guests' limits, which are not the free plan's.
  const asGuest = account.guest && tier === 'free';
  const limit = courseLimitFor(tier, account.guest, await guestLimits());
  // A course being started again is one course, not two: the one it replaces is not counted against the limit.
  if (!mayStartCourse(tier, (await coursesUnderWay(account.id)) - (replacing ? 1 : 0), limit)) {
    throw new Refused(
      'course_limit',
      asGuest
        ? `Without an account you can have ${limit === 1 ? 'one course' : `${limit} courses`} under way at a time. Finish it, or make a free account for ${FREE_COURSE_LIMIT} at a time.`
        : `A free account has ${FREE_COURSE_LIMIT} courses under way at a time. Finish or remove one, or go Pro for as many as you like.`,
      403,
    );
  }
  // Counted against what a guest, their address and all guests together may have in a day, and refused past it.
  // Changing how a course is written in its first minutes, once, is not a second course for the day.
  const free = replacing !== null && !replacing.restarted && Date.now() - replacing.createdAt.getTime() < RESTART_WINDOW_MS;
  if (asGuest) await spendForGuest('course', account, address, new Date(), free);
  if (!(await consumeRateLimit(String(account.id), '/site/course/user'))) {
    throw new Refused('slow_down', 'That is a lot of new courses in one hour. Try again in a while.', 429);
  }

  // How this course is to be written: what was picked as it was started, or the account's usual way. It goes with
  // the course and leaves the account's own choice as it was.
  const depth = request.depth ?? (await depthOf(account.id));
  // Where the reader is, when the page said so with the request: kept first, since the units of the plan and of
  // every lesson go by it, and a guest's first course is asked for before anything else has told us.
  if (request.timeZone) await chooseTimeZone(account.id, request.timeZone);
  const units = await unitsOf(account.id);
  // A course is planned by the model that will write it: a stronger one for Pro.
  const made = getWriter(tier, depth)!;

  let outline;
  try {
    outline = await made.writer.outline({ topic: request.topic, difficulty: request.difficulty, depth, units });
  } catch (error) {
    if (error instanceof TopicRefused) throw new Refused('topic_refused', error.message, 422);
    console.error('An outline did not come back.', error);
    throw new Refused('writer_failed', 'The plan for that course did not come back. Try again.', 502);
  }

  const db = await getDb();
  const [saved] = await db
    .insert(course)
    .values({
      userId: account.id,
      topic: request.topic,
      title: outline.title,
      blurb: outline.blurb,
      scope: outline.scope || null,
      subject: outline.subject ?? subjectOf(request.topic, outline.title),
      depth,
      quiz: request.quiz ?? true,
      difficulty: request.difficulty,
      model: made.model,
      restarted: replacing !== null,
    })
    .returning();
  if (!saved) throw new Error('The course was not saved.');
  const lessons = await db
    .insert(lesson)
    .values(outline.lessons.map((entry, position) => ({ courseId: saved.id, position, title: entry.title, aim: entry.aim })))
    .returning();

  // The new one is planned: the one it replaces goes, with the lesson that was written for it.
  if (replacing) await db.delete(course).where(eq(course.id, replacing.id));

  // Two requests at the same moment can both pass the check above, each before the other's course exists. So it is
  // asked again now that this one does: if that put them over, the later of the two is taken back and refused.
  // A course begun in the same moment may not have its lessons yet, so one that is that new is counted as under way.
  const justNow = gte(course.createdAt, new Date(Date.now() - 5 * 60 * 1000));
  const unplanned = limit === null ? [] : await db.select({ id: course.id }).from(course).where(and(eq(course.userId, account.id), ne(course.id, saved.id), justNow, notExists(db.select({ one: sql`1` }).from(lesson).where(eq(lesson.courseId, course.id)))));
  if (limit !== null && (await coursesUnderWay(account.id)) + unplanned.length > limit) {
    const [earlier] = await db.select({ id: course.id }).from(course).where(and(eq(course.userId, account.id), lt(course.id, saved.id), justNow)).limit(1);
    if (earlier) {
      await db.delete(course).where(eq(course.id, saved.id));
      throw new Refused('course_limit', 'Another course was being started at the same moment, and that is as many as you can have under way. Finish one first.', 403);
    }
  }
  // A topic that had been put by for later is under way now, and comes off the list.
  await topicStarted(account.id, request.topic);
  const first = lessons.find((entry) => entry.position === 0);
  if (first) afterResponse(ensureWritten(first.id), 'Writing a first lesson');
  return summarise(saved, lessons, new Map());
}

// ---- A detour ------------------------------------------------------------------------

/** How a term is found in a lesson's text: as the words of a link to "term". */
const marksTerm = (body: string, term: string) => body.toLowerCase().includes(`[${term.toLowerCase()}](term `);

/**
 * Begins one short lesson on a term met in a lesson, for somebody who cannot
 * follow the lesson without it, and says which lesson that is. They read it
 * and come back to where they were.
 *
 * The term has to be one the lesson itself marks as a term. That keeps a
 * detour about the lesson it left, and means this cannot be used to have a
 * lesson written on anything at all without the plan that would refuse it.
 *
 * It is a course of one lesson, flagged so it is never listed or counted as
 * one. A reader who asks for the same term again, from any lesson, is given
 * the one they have. Nothing is counted here: the lesson is counted where
 * every lesson is, when its writing begins.
 */
export async function startDetour(account: SignedInUser, lessonUuid: string, asked: DetourRequest): Promise<{ lessonId: string }> {
  if (!getWriter()) throw new Refused('no_writer', 'Lessons cannot be written yet: the site has no model key.', 503);
  const { lesson: from, course: parent } = await ownedLesson(account, lessonUuid);
  const db = await getDb();
  const parts = await db.select({ body: segment.body }).from(segment).where(eq(segment.lessonId, from.id));
  const term = asked.term.trim();
  // A detour is on something the lesson says: a term its writer marked, or any words of it that the reader marked
  // and looked up. Either way it has to be in the lesson, so a detour cannot be had on anything at all.
  const bodies = parts.map((part) => part.body);
  if (!bodies.some((body) => marksTerm(body, term)) && !passageRound(bodies, term)) throw new Refused('not_found', 'That is not in this lesson.', 404);

  const had = await db
    .select({ lessonUuid: lesson.uuid })
    .from(course)
    .innerJoin(lesson, eq(lesson.courseId, course.id))
    .where(and(eq(course.userId, account.id), eq(course.detour, true), sql`lower(${course.topic}) = ${term.toLowerCase()}`))
    .orderBy(asc(course.id))
    .limit(1);
  if (had[0]) return { lessonId: had[0].lessonUuid };

  const [saved] = await db
    .insert(course)
    .values({
      userId: account.id,
      topic: term,
      title: term.charAt(0).toUpperCase() + term.slice(1),
      // A detour is short whatever its reader's courses are: it is an aside, and the lesson they left is waiting.
      depth: 'quick',
      difficulty: 'beginner',
      subject: parent.subject,
      detour: true,
    })
    .returning();
  if (!saved) throw new Error('The detour was not saved.');
  const [made] = await db
    .insert(lesson)
    .values({
      courseId: saved.id,
      position: 0,
      title: saved.title,
      aim: `Say what ${term} is, plainly and from the ground up, for somebody who met the term in the middle of a lesson in "${parent.title}" and could not follow without it. It is one short lesson and the whole of what they will read on it: when it ends they should be able to go back and carry on.`,
    })
    .returning();
  if (!made) throw new Error('The detour was not saved.');
  afterResponse(ensureWritten(made.id), 'Writing a detour');
  return { lessonId: made.uuid };
}

// ---- Writing a lesson ---------------------------------------------------------------

interface WriteOptions {
  /** Take up a lesson whose last writing failed. Otherwise a failed one is left for its learner to ask again. */
  retry?: boolean;
}

/**
 * Takes a lesson to write, if it is there to take: not yet begun, failed and
 * asked for again, or begun so long ago that its writer is gone. It is one
 * statement, so two requests cannot both take it.
 */
async function claim(lessonId: number, retry: boolean): Promise<LessonRow | null> {
  const db = await getDb();
  const now = new Date();
  const abandoned = and(eq(lesson.status, 'writing'), lt(lesson.writingStartedAt, new Date(now.getTime() - WRITING_TIMEOUT_MS)));
  const free = retry ? or(inArray(lesson.status, ['pending', 'failed']), abandoned) : or(eq(lesson.status, 'pending'), abandoned);
  const [taken] = await db
    .update(lesson)
    .set({ status: 'writing', writingStartedAt: now })
    .where(and(eq(lesson.id, lessonId), free))
    .returning();
  return taken ?? null;
}

/** How the learner's last scored answers in a course went: how many, and how many of them were right. */
async function recentAnswers(courseId: number, userId: number): Promise<{ answers: number; accuracy: number }> {
  const db = await getDb();
  const recent = await db
    .select({ correct: attempt.correct })
    .from(attempt)
    .innerJoin(question, eq(question.id, attempt.questionId))
    .innerJoin(segment, eq(segment.id, question.segmentId))
    .innerJoin(lesson, eq(lesson.id, segment.lessonId))
    .where(and(eq(lesson.courseId, courseId), eq(attempt.userId, userId), eq(question.scored, true)))
    .orderBy(desc(attempt.createdAt), desc(attempt.id))
    .limit(PACING_WINDOW);
  return { answers: recent.length, accuracy: accuracyPct(recent.filter((entry) => entry.correct).length, recent.length) };
}

/** Keeps a written lesson's parts and questions under its row. The row itself is marked ready by whoever calls. */
export async function saveLesson(lessonId: number, written: GeneratedLesson): Promise<void> {
  const db = await getDb();
  const segments = await db
    .insert(segment)
    .values(written.segments.map((entry, position) => ({ lessonId, position, kind: entry.type, title: entry.title, body: entry.body })))
    .returning({ id: segment.id, position: segment.position });
  const questions = segments.flatMap((saved) => {
    const from = written.segments[saved.position];
    if (!from) return [];
    return from.questions.map((entry, position) => ({
      segmentId: saved.id,
      position,
      kind: entry.type,
      prompt: entry.prompt,
      options: entry.options ?? null,
      correctIndex: entry.correctIndex ?? null,
      expectedAnswer: entry.expectedAnswer ?? null,
      explanation: entry.explanation ?? null,
      scored: !UNSCORED_KINDS.includes(from.type),
    }));
  });
  if (questions.length > 0) await db.insert(question).values(questions);
}

/** How long after a course is started it can be started again another way without counting as one more course. */
const RESTART_WINDOW_MS = 10 * 60 * 1000;

/**
 * Starts a course again from its plan, pitched and written another way: for
 * somebody who took what was offered and then thought better of it. Only
 * while nothing in it is finished, since after that there is something to
 * lose. The topic is the one they typed, unless they give it again: a slip
 * of the thumb is put right the same way.
 */
export async function restartCourse(account: SignedInUser, courseUuid: string, asked: RestartCourseRequest, tier: Tier, address: string | null = null): Promise<CourseView> {
  const db = await getDb();
  const [old] = await db.select().from(course).where(and(eq(course.uuid, courseUuid), eq(course.userId, account.id))).limit(1);
  if (!old) throw new Refused('not_found', 'There is no such course.', 404);
  const [done] = await db
    .select({ id: lessonProgress.id })
    .from(lessonProgress)
    .innerJoin(lesson, eq(lesson.id, lessonProgress.lessonId))
    .where(and(eq(lesson.courseId, old.id), eq(lessonProgress.userId, account.id)))
    .limit(1);
  if (done) throw new Refused('too_late', 'You have finished a lesson in this course, so it stays as it is. Start a new course to have it written another way.', 409);
  // The topic too, when it is given: a slip of the thumb or a thought finished too late is put right the same way.
  return createCourse(account, { topic: asked.topic ?? old.topic, difficulty: asked.difficulty, depth: asked.depth, quiz: asked.quiz ?? old.quiz }, tier, address, old);
}

/** How much of a new topic an account usually knows already: what a new course starts out pitched at. */
export async function levelOf(userId: number): Promise<Difficulty> {
  const db = await getDb();
  const [row] = await db.select({ level: learner.level }).from(learner).where(eq(learner.userId, userId)).limit(1);
  return row?.level ?? 'beginner';
}

/** Keeps how much of a new topic an account usually knows already. It is for courses started from here on: none that exists is changed. */
export async function chooseLevel(userId: number, level: Difficulty): Promise<void> {
  const db = await getDb();
  await db.insert(learner).values({ userId, level }).onConflictDoUpdate({ target: learner.userId, set: { level, updatedAt: new Date() } });
}

/** Which units an account's lessons are written in: by the time zone its days are counted in. */
export async function unitsOf(userId: number): Promise<Units> {
  const db = await getDb();
  const [row] = await db.select({ timeZone: learner.timeZone }).from(learner).where(eq(learner.userId, userId)).limit(1);
  return unitsFor(row?.timeZone);
}

/** How an account likes its lessons written. */
export async function depthOf(userId: number): Promise<Depth> {
  const db = await getDb();
  const [row] = await db.select({ depth: learner.depth }).from(learner).where(eq(learner.userId, userId)).limit(1);
  return row?.depth ?? DEFAULT_DEPTH;
}

/**
 * Keeps how an account likes its lessons written. It is what a new course
 * starts out offering, and it holds for every lesson written from here on in
 * the courses there already are, whatever each was started with: saying it
 * here is saying it for all of them. A lesson already written but not yet
 * answered was written the old way, so it is put back to be written again:
 * otherwise the change would not show until the lesson after next.
 */
export async function chooseDepth(userId: number, depth: Depth): Promise<void> {
  const db = await getDb();
  const was = await depthOf(userId);
  await db.insert(learner).values({ userId, depth }).onConflictDoUpdate({ target: learner.userId, set: { depth, updatedAt: new Date() } });
  const own = await db
    .update(course)
    .set({ depth: null })
    .where(and(eq(course.userId, userId), isNotNull(course.depth), ne(course.depth, depth)))
    .returning({ id: course.id });
  if (was === depth && own.length === 0) return;

  const unread = await db
    .select({ id: lesson.id })
    .from(lesson)
    .innerJoin(course, eq(course.id, lesson.courseId))
    .where(
      and(
        eq(course.userId, userId),
        eq(lesson.status, 'ready'),
        or(isNull(lesson.depth), ne(lesson.depth, depth)),
        notExists(db.select({ id: lessonProgress.id }).from(lessonProgress).where(and(eq(lessonProgress.lessonId, lesson.id), eq(lessonProgress.userId, userId)))),
        notExists(
          db
            .select({ id: attempt.id })
            .from(attempt)
            .innerJoin(question, eq(question.id, attempt.questionId))
            .innerJoin(segment, eq(segment.id, question.segmentId))
            .where(and(eq(segment.lessonId, lesson.id), eq(attempt.userId, userId))),
        ),
      ),
    );
  const ids = unread.map((entry) => entry.id);
  if (ids.length === 0) return;
  await db.delete(segment).where(inArray(segment.lessonId, ids));
  await db.update(lesson).set({ status: 'pending', takeaway: '', depth: null }).where(and(inArray(lesson.id, ids), eq(lesson.status, 'ready')));
}

/**
 * Writes a lesson if nobody else is, and says how it stands afterwards. The
 * lesson is pitched from how its learner's last answers went, and is told what
 * the lessons before it taught.
 */
export async function ensureWritten(lessonId: number, options: WriteOptions = {}): Promise<LessonRow['status']> {
  const db = await getDb();
  const taken = await claim(lessonId, options.retry ?? false);
  if (!taken) {
    const [current] = await db.select({ status: lesson.status }).from(lesson).where(eq(lesson.id, lessonId)).limit(1);
    return current?.status ?? 'failed';
  }

  try {
    const [parent] = await db.select().from(course).where(eq(course.id, taken.courseId)).limit(1);
    if (!parent) throw new Error('The lesson has no course.');
    const depth = parent.depth ?? (await depthOf(parent.userId));
    // The plan is read as each lesson is written, so going Pro tells from the very next lesson, and leaving it does too.
    const tier = await tierOf(parent.userId);
    // A guest's lessons are counted by the day, against limits of their own, unless they have bought Pro. It is
    // counted here, where a writing begins, and nowhere else: whichever way a lesson comes to be written, by the
    // page that wants it or ahead of the page, it comes through here once.
    const [owner] = await db.select({ guest: user.isAnonymous }).from(user).where(eq(user.id, parent.userId)).limit(1);
    if (owner?.guest && tier === 'free') await spendForGuest('lesson', { id: parent.userId }, null);
    const made = getWriter(tier, depth);
    if (!made) throw new Error('The site has no model key.');
    const outline = await db.select().from(lesson).where(eq(lesson.courseId, parent.id)).orderBy(asc(lesson.position));

    let difficulty: Difficulty = parent.difficulty;
    let pacingReason: string | null = null;
    let pacing: string | undefined;
    if (taken.position > 0) {
      const { answers, accuracy } = await recentAnswers(parent.id, parent.userId);
      const recommended = recommendDifficulty(accuracy, parent.difficulty, answers);
      difficulty = recommended.difficulty;
      pacing = pacingNote(recommended, accuracy);
      if (recommended.direction !== 'hold') pacingReason = recommended.reason;
    }

    // Anything left by a writing that failed part way goes first.
    await db.delete(segment).where(eq(segment.lessonId, taken.id));
    const asWritten = await made.writer.lesson({
      course: parent.title,
      difficulty,
      outline: outline.map((entry) => ({ title: entry.title, aim: entry.aim })),
      position: taken.position,
      taught: outline.filter((entry) => entry.position < taken.position && entry.takeaway).map((entry) => entry.takeaway),
      pacing,
      depth,
      units: await unitsOf(parent.userId),
      again: taken.retold,
      quiz: parent.quiz,
    });
    // The writer was told to ask nothing. This makes sure a reader who said no questions is shown none.
    // And the pictures it asked for are looked up, and put in where they were found.
    const written = await withFoundPictures(parent.quiz ? asWritten : withoutQuestions(asWritten));
    await saveLesson(taken.id, written);
    await db
      .update(lesson)
      .set({
        status: 'ready',
        takeaway: written.takeaway,
        estMinutes: Math.min(written.estMinutes, 10),
        difficulty,
        pacingReason,
        depth,
        failure: null,
        model: made.model,
        // Kept so the next reader to wait can be told about how long it will be.
        wroteMs: taken.writingStartedAt ? Date.now() - taken.writingStartedAt.getTime() : null,
      })
      .where(eq(lesson.id, taken.id));
    return 'ready';
  } catch (error) {
    // Refused, and not failed: the lesson is put back as it was, to be written another day or once there is an
    // account, and whoever asked is told why.
    if (error instanceof Refused) {
      await db.update(lesson).set({ status: 'pending' }).where(eq(lesson.id, taken.id));
      throw error;
    }
    console.error(`Lesson ${taken.uuid} was not written.`, error);
    await db.delete(segment).where(eq(segment.lessonId, taken.id));
    const failure = (error instanceof Error ? error.message : String(error)).slice(0, 1000);
    await db.update(lesson).set({ status: 'failed', failure }).where(eq(lesson.id, taken.id));
    return 'failed';
  }
}

// ---- Reading a lesson --------------------------------------------------------------

/** A lesson and its course, if the lesson is this account's. */
export async function ownedLesson(account: SignedInUser, lessonUuid: string): Promise<{ lesson: LessonRow; course: CourseRow }> {
  const db = await getDb();
  const [found] = await db
    .select({ lesson, course })
    .from(lesson)
    .innerJoin(course, eq(course.id, lesson.courseId))
    .where(and(eq(lesson.uuid, lessonUuid), eq(course.userId, account.id)))
    .limit(1);
  if (!found) throw NOT_FOUND();
  return found;
}

/** How an attempt is shown to the learner who made it. Only then is the answer key given out. */
export function shownAttempt(
  made: Pick<typeof attempt.$inferSelect, 'correct' | 'selectedIndex' | 'answerText' | 'feedback'> & { appeal?: Appeal | null },
  asked: Pick<typeof question.$inferSelect, 'correctIndex' | 'expectedAnswer' | 'explanation'>,
  xp = 0,
  /** What a second look is asked for with, when one is on offer. */
  appealId: string | null = null,
): AnswerResult {
  return {
    correct: made.correct,
    correctIndex: asked.correctIndex,
    selectedIndex: made.selectedIndex,
    answerText: made.answerText,
    expectedAnswer: asked.expectedAnswer,
    explanation: asked.explanation,
    feedback: made.feedback,
    xp,
    appealId: made.appeal ? null : appealId,
    appeal: made.appeal ?? null,
  };
}

/**
 * Whether a second look is on offer for an answer in a lesson, and if so what
 * to ask for it with. It is for a written answer that counted, was marked
 * wrong, and has not had one.
 */
export function appealOf(
  made: Pick<typeof attempt.$inferSelect, 'uuid' | 'correct' | 'answerText' | 'appeal'>,
  asked: Pick<typeof question.$inferSelect, 'kind' | 'scored'>,
): string | null {
  return asked.kind !== 'mcq' && asked.scored && !made.correct && made.answerText && !made.appeal ? made.uuid : null;
}

/**
 * A lesson as its learner sees it. One not yet written is written now, unless
 * somebody is already at it, in which case it comes back as `writing` and the
 * page asks again. No answer key is in it, except to questions already answered.
 */
export async function getLessonView(account: SignedInUser, lessonUuid: string, retry = false): Promise<LessonView> {
  const db = await getDb();
  let { lesson: row, course: parent } = await ownedLesson(account, lessonUuid);
  const siblings = await db
    .select({ id: lesson.id, uuid: lesson.uuid, position: lesson.position, title: lesson.title, aim: lesson.aim })
    .from(lesson)
    .where(eq(lesson.courseId, parent.id))
    .orderBy(asc(lesson.position));
  const before = siblings.find((entry) => entry.position === row.position - 1);
  const after = siblings.find((entry) => entry.position === row.position + 1);
  const done = await db
    .select({ lessonId: lessonProgress.lessonId })
    .from(lessonProgress)
    .where(
      and(
        eq(lessonProgress.userId, account.id),
        inArray(
          lessonProgress.lessonId,
          siblings.map((entry) => entry.id),
        ),
      ),
    );
  const completed = new Set(done.map((entry) => entry.lessonId));
  if (before && !completed.has(before.id)) throw new Refused('locked', 'Finish the lesson before this one first.', 403);

  if (row.status !== 'ready') {
    // Counted once, by the request that sets a writing going. The page asks again every little while until the
    // lesson is there, and those askings are not lessons: counted, a slow lesson used up the hour by being waited for.
    const starts = row.status === 'pending' || (row.status === 'failed' && retry);
    if (starts && !(await consumeRateLimit(String(account.id), '/site/lesson/written'))) {
      throw new Refused('slow_down', 'That is a lot of lessons in one hour. Come back in a while.', 429);
    }
    const status = await ensureWritten(row.id, { retry });
    row = { ...row, status };
    // Read again either way: written, it has its text; failed, it has why.
    if (status === 'ready' || status === 'failed') ({ lesson: row } = await ownedLesson(account, lessonUuid));
  }

  const view: LessonView = {
    id: row.uuid,
    courseId: parent.uuid,
    courseTitle: parent.title,
    scope: row.position === 0 ? parent.scope : null,
    // Said with the first lesson while nothing is finished: the one moment the course can still be started again another way.
    written: row.position === 0 && completed.size === 0 && !parent.detour ? { difficulty: parent.difficulty, depth: parent.depth ?? (await depthOf(account.id)), topic: parent.topic, quiz: parent.quiz } : null,
    position: row.position,
    lessonsTotal: siblings.length,
    detour: parent.detour,
    previousLessonId: before?.uuid ?? null,
    // The next lesson is open only once this one is finished, so that is the only time the way to it is given.
    nextLessonId: after && completed.has(row.id) ? after.uuid : null,
    title: row.title,
    aim: row.aim,
    // The Professor at something to do with it, if he has been drawn at any such thing.
    scene: sceneForLesson(
      `${parent.title} ${parent.topic}`,
      siblings,
      siblings.findIndex((entry) => entry.id === row.id),
    ),
    status: row.status,
    estMinutes: row.estMinutes,
    completed: completed.has(row.id),
    pacingReason: row.pacingReason,
    // Why it was not written is for whoever runs the site: to anybody else it would be noise.
    failure: row.status === 'failed' && isAdmin(account) ? row.failure : null,
    feedback: null,
    listed: await isListed(account.id, row.id),
    retold: row.retold,
    place: null,
    format: 'steps',
    segments: [],
  };
  if (row.status !== 'ready') return view;

  const [said] = await db
    .select({ helpful: lessonFeedback.helpful, rating: lessonFeedback.rating, comment: lessonFeedback.comment })
    .from(lessonFeedback)
    .where(and(eq(lessonFeedback.userId, account.id), eq(lessonFeedback.lessonId, row.id)))
    .limit(1);
  view.feedback = said ?? null;

  const [kept] = await db.select({ at: lessonPlace.at }).from(lessonPlace).where(and(eq(lessonPlace.userId, account.id), eq(lessonPlace.lessonId, row.id))).limit(1);
  view.place = kept?.at ?? null;

  const segments = await db.select().from(segment).where(eq(segment.lessonId, row.id)).orderBy(asc(segment.position));
  const segmentIds = segments.map((entry) => entry.id);
  const questions =
    segmentIds.length > 0
      ? await db.select().from(question).where(inArray(question.segmentId, segmentIds)).orderBy(asc(question.position))
      : [];
  const questionIds = questions.map((entry) => entry.id);
  const attempts =
    questionIds.length > 0
      ? await db
          .select()
          .from(attempt)
          .where(and(eq(attempt.userId, account.id), inArray(attempt.questionId, questionIds)))
      : [];
  const answered = new Map(attempts.map((entry) => [entry.questionId, entry]));

  view.segments = segments.map((entry) => ({
    id: entry.uuid,
    kind: entry.kind,
    title: entry.title,
    body: entry.body,
    scored: !UNSCORED_KINDS.includes(entry.kind),
    questions: questions
      .filter((asked) => asked.segmentId === entry.id)
      .map((asked) => {
        const made = answered.get(asked.id);
        return {
          id: asked.uuid,
          kind: asked.kind,
          prompt: asked.prompt,
          options: asked.options,
          answered: made ? shownAttempt(made, asked, 0, appealOf(made, asked)) : null,
        };
      }),
  }));
  // A chapter is a lesson written as one, with every question at its end. A lesson written at textbook depth
  // before there were chapters has questions part way through, and is still read in steps.
  const lastReading = view.segments.findLastIndex((entry) => entry.questions.length === 0);
  const firstAsking = view.segments.findIndex((entry) => entry.questions.length > 0);
  if (formatOf(row.depth) === 'chapter' && firstAsking > lastReading) view.format = 'chapter';
  return view;
}

/** Marks a course as lately touched, so it sorts to the top of its owner's list. */
export async function touchCourse(courseId: number): Promise<void> {
  const db = await getDb();
  await db.update(course).set({ updatedAt: sql`now()` }).where(eq(course.id, courseId));
}

/**
 * Starts the lesson after this one being written, while this one is being
 * read. A lesson takes minutes to read and under one to write, so the next is
 * there when it is asked for, where it used to be begun only as this one was
 * finished and its reader watched all of the writing.
 *
 * What that costs: how hard the next lesson is goes by the answers up to the
 * lesson before this one, not by this one's, so it follows the reader a
 * lesson late. And a lesson is now and then written for somebody who reads
 * no further, which is why the page asks only once its reader is past the
 * first sheet.
 *
 * It answers at once and the writing goes on after. A lesson already written,
 * being written, or refused for the day is left as it is.
 */
export async function writeNextAhead(account: SignedInUser, lessonUuid: string): Promise<{ started: boolean }> {
  const { lesson: row } = await ownedLesson(account, lessonUuid);
  // The next is written from what this one left its reader knowing, so this one has to be there first.
  if (row.status !== 'ready') return { started: false };
  const db = await getDb();
  const [next] = await db
    .select({ id: lesson.id, status: lesson.status })
    .from(lesson)
    .where(and(eq(lesson.courseId, row.courseId), eq(lesson.position, row.position + 1)))
    .limit(1);
  if (!next || next.status !== 'pending') return { started: false };
  afterResponse(ensureWritten(next.id), 'Writing the next lesson ahead');
  return { started: true };
}

/** How long a lesson's writing is taken to last before any has been timed: a guess by how much there is to write. */
const USUAL_WRITING_MS: Record<Depth, number> = { quick: 20_000, fuller: 40_000, deep: 60_000 };
/** How many of the latest lessons the usual time is taken from. */
const TIMED_LESSONS = 15;

/**
 * What to show somebody waiting for a lesson: what it is, the course's plan,
 * how long the writing has been going and how long it usually takes. The
 * usual time is the middle one of the latest lessons written at this depth,
 * whoever they were for, so it follows the model and the instructions as
 * they change without anybody having to measure.
 *
 * It starts nothing and waits for nothing: the page asks for the lesson
 * itself as well, and that is what sets a writing going.
 */
export async function waitFor(account: SignedInUser, lessonUuid: string): Promise<LessonWait> {
  const { lesson: row, course: parent } = await ownedLesson(account, lessonUuid);
  const db = await getDb();
  const depth = parent.depth ?? (await depthOf(parent.userId));
  const [plan, timed] = await Promise.all([
    db.select({ title: lesson.title, aim: lesson.aim }).from(lesson).where(eq(lesson.courseId, parent.id)).orderBy(asc(lesson.position)),
    db
      .select({ took: lesson.wroteMs })
      .from(lesson)
      .where(and(eq(lesson.status, 'ready'), eq(lesson.depth, depth), isNotNull(lesson.wroteMs)))
      .orderBy(desc(lesson.id))
      .limit(TIMED_LESSONS),
  ]);
  const times = timed.map((entry) => entry.took ?? 0).sort((one, other) => one - other);
  return {
    courseTitle: parent.title,
    position: row.position,
    title: row.title,
    aim: row.aim,
    status: row.status,
    elapsedMs: row.status === 'writing' && row.writingStartedAt ? Math.max(0, Date.now() - row.writingStartedAt.getTime()) : 0,
    // Three or more, and the middle one is trusted over the guess.
    usualMs: times.length >= 3 ? times[Math.floor(times.length / 2)]! : USUAL_WRITING_MS[depth],
    plan,
  };
}

/**
 * Writes a lesson a second time, another way, for a reader who has finished
 * it and did not find that it went in. The aim is the same and the telling is
 * new, with new questions.
 *
 * It is done once to a lesson, since each telling costs a lesson's writing.
 * The answers given to the first telling go with it, as do the questions they
 * were to; the score, the XP and the streak they earned stay. A guest's is
 * counted as one of their lessons for the day, and one refused for that is
 * left exactly as it was.
 */
export async function tellAgain(account: SignedInUser, lessonUuid: string): Promise<{ status: LessonRow['status'] }> {
  const { lesson: row } = await ownedLesson(account, lessonUuid);
  const db = await getDb();
  const [done] = await db.select({ id: lessonProgress.id }).from(lessonProgress).where(and(eq(lessonProgress.userId, account.id), eq(lessonProgress.lessonId, row.id))).limit(1);
  if (!done) throw new Refused('not_finished', 'Finish the lesson first. Then it can be explained another way.', 409);
  if (row.retold) throw new Refused('told_twice', 'This lesson has been explained a second way already. The tutor, or a new course on just this, can take it further.', 409);
  if (!(await consumeRateLimit(String(account.id), '/site/lesson/written'))) {
    throw new Refused('slow_down', 'That is a lot of lessons in one hour. Come back in a while.', 429);
  }
  // One statement takes it, so two askings cannot both: the second finds it told already.
  const [taken] = await db
    .update(lesson)
    .set({ status: 'pending', retold: true })
    .where(and(eq(lesson.id, row.id), eq(lesson.status, 'ready'), eq(lesson.retold, false)))
    .returning({ id: lesson.id });
  if (!taken) throw new Refused('told_twice', 'This lesson is being written again already.', 409);
  // The new telling opens at its first sheet, not where the first was left.
  await db.delete(lessonPlace).where(and(eq(lessonPlace.userId, account.id), eq(lessonPlace.lessonId, row.id)));
  try {
    return { status: await ensureWritten(row.id) };
  } catch (error) {
    // Refused before anything was written (a guest out of lessons for the day): the first telling is still there, whole.
    if (error instanceof Refused) await db.update(lesson).set({ status: 'ready', retold: false }).where(eq(lesson.id, row.id));
    throw error;
  }
}

/** Keeps the part of a lesson a reader has got to, so the lesson opens there next time, on whatever machine. */
export async function keepPlace(account: SignedInUser, lessonUuid: string, at: number): Promise<{ at: number }> {
  const { lesson: row } = await ownedLesson(account, lessonUuid);
  const db = await getDb();
  await db
    .insert(lessonPlace)
    .values({ userId: account.id, lessonId: row.id, at })
    .onConflictDoUpdate({ target: [lessonPlace.userId, lessonPlace.lessonId], set: { at, updatedAt: new Date() } });
  return { at };
}
