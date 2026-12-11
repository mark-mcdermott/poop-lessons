import type { GeneratedLesson, LessonRequest, LessonWriter } from '@pooplessons/lessons';
import { and, eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { AVATAR_MAX_BYTES, keepAvatar, pictureKind, readAvatar, removeAvatar } from '../src/server/avatars';
import { chooseDepth, createCourse, deleteCourse, getCourse, getLessonView, keepPlace, listCourses, restartCourse, tellAgain, waitFor, writeNextAhead } from '../src/server/courses';
import { dropFromList, keepForLater, listFor } from '../src/server/list';
import { appealAnswer } from '../src/server/appeals';
import { getDb } from '../src/server/db';
import { feedbackReport, saveFeedback } from '../src/server/feedback';
import { learner as learnerTable, lesson, lessonProgress, question, reviewCard, subscription, user, xpEvent } from '../src/server/db/schema';
import { useSecondMarker } from '../src/server/grader';
import { completeLesson, getMe, getProgress, learnerStats, SETTLING_MS, submitAnswer } from '../src/server/learning';
import { getReviewQueue, gradeReview } from '../src/server/review';
import { chooseTimeZone, touchStreak } from '../src/server/rewards';
import type { SignedInUser } from '../src/server/session';
import { Refused } from '../src/server/site';
import { useWriter } from '../src/server/writer';

// The whole loop against a real Postgres in memory, built from the committed
// migration: a course is planned, a lesson written, answered, finished and
// reviewed. The writer is a stand-in, so no model is called.

const asked: LessonRequest[] = [];

function written(request: LessonRequest): GeneratedLesson {
  const title = request.outline[request.position]?.title ?? 'Untitled';
  const mcq = (prompt: string) => ({ type: 'mcq' as const, prompt, options: ['wrong', 'right', 'also wrong'], correctIndex: 1, explanation: 'Because.' });
  return {
    title,
    estMinutes: 3,
    takeaway: `What "${title}" taught.`,
    segments: [
      { title: 'Hook', type: 'hook', body: 'A puzzle.', questions: [] },
      { title: 'How', type: 'mechanism', body: 'The idea, shown.', questions: [] },
      { title: 'Guess', type: 'predict', body: 'What next?', questions: [mcq('Guess?')] },
      { title: 'Answer', type: 'reveal', body: 'This, and why.', questions: [] },
      {
        title: 'Check',
        type: 'check',
        body: '',
        questions: [mcq('First?'), { type: 'short_answer', prompt: 'Why?', expectedAnswer: 'Yeast makes gas that gluten traps.' }],
      },
    ],
  };
}

const writer: LessonWriter = {
  outline: async ({ topic }) => ({
    title: topic,
    blurb: `All about ${topic}.`,
    lessons: [
      { title: 'One', aim: 'Know one.' },
      { title: 'Two', aim: 'Know two.' },
    ],
  }),
  lesson: async (request) => {
    asked.push(request);
    return written(request);
  },
};

let account: SignedInUser;
let other: SignedInUser;

async function addUser(email: string): Promise<SignedInUser> {
  const db = await getDb();
  const [row] = await db.insert(user).values({ name: email, email, emailVerified: true }).returning();
  if (!row) throw new Error('no user');
  return { id: row.id, uuid: row.uuid, name: row.name, email: row.email, guest: row.isAnonymous };
}

/** A lesson once whoever is writing it has finished. */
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

beforeAll(async () => {
  useWriter({ writer, model: 'stand-in' });
  account = await addUser('learner@example.com');
  other = await addUser('other@example.com');
});

describe('a course, from topic to review', () => {
  let courseId: string;
  let firstId: string;
  let secondId: string;

  it('plans a course and writes its first lesson', async () => {
    const course = await createCourse(account, { topic: 'Bread', difficulty: 'beginner' }, 'free');
    courseId = course.id;
    expect(course.lessons.map((entry) => [entry.title, entry.locked])).toEqual([
      ['One', false],
      ['Two', true],
    ]);
    firstId = course.lessons[0]!.id;
    secondId = course.lessons[1]!.id;

    const view = await ready(account, firstId);
    expect(view.segments.map((segment) => segment.kind)).toEqual(['hook', 'mechanism', 'predict', 'reveal', 'check']);
    expect(view.segments[2]?.scored).toBe(false);
    // No answer key goes out with a lesson.
    expect(JSON.stringify(view)).not.toContain('correctIndex":1');
    expect(JSON.stringify(view)).not.toContain('Yeast makes gas');
    expect(asked).toHaveLength(1);
  });

  it('keeps a lesson shut until the one before is finished, and from anybody else', async () => {
    expect(await refusal(getLessonView(account, secondId))).toBe('locked');
    expect(await refusal(getLessonView(other, firstId))).toBe('not_found');
    expect(await refusal(getCourse(other, courseId))).toBe('not_found');
  });

  it('marks answers, pays for the first only, and never scores a guess', async () => {
    const view = await ready(account, firstId);
    const guess = view.segments[2]!.questions[0]!;
    const [mcq, writtenQuestion] = view.segments[4]!.questions;

    const guessed = await submitAnswer(account, { questionId: guess.id, selectedIndex: 0 });
    expect(guessed).toMatchObject({ correct: false, correctIndex: 1, xp: 0 });

    const right = await submitAnswer(account, { questionId: mcq!.id, selectedIndex: 1 });
    expect(right).toMatchObject({ correct: true, xp: 10, explanation: 'Because.' });
    const again = await submitAnswer(account, { questionId: mcq!.id, selectedIndex: 0 });
    expect(again).toMatchObject({ correct: true, selectedIndex: 1, xp: 0 });

    const wrote = await submitAnswer(account, { questionId: writtenQuestion!.id, answerText: 'the yeast makes gas and gluten traps it' });
    expect(wrote).toMatchObject({ correct: true, xp: 10, expectedAnswer: 'Yeast makes gas that gluten traps.' });
    expect(wrote.feedback).toBeTruthy();

    expect(await refusal(submitAnswer(other, { questionId: mcq!.id, selectedIndex: 1 }))).toBe('not_found');
    const db = await getDb();
    expect(await db.$count(reviewCard, eq(reviewCard.userId, account.id))).toBe(2);
  });

  it('finishes a lesson once, and the next is written from what went before', async () => {
    // Until it is finished a lesson leads nowhere: there is none before the first, and the next is still shut.
    expect(await ready(account, firstId)).toMatchObject({ previousLessonId: null, nextLessonId: null });
    const done = await completeLesson(account, firstId);
    expect(done).toMatchObject({ score: 100, correct: 2, total: 2, xp: 75 + 5, streak: 1, streakGrew: true, nextLessonId: secondId, courseFinished: false });
    expect(done.badges.map((badge) => badge.slug)).toEqual(['first-flush', 'clean-sweep']);

    const repeat = await completeLesson(account, firstId);
    expect(repeat).toMatchObject({ xp: 0, streakGrew: false, badges: [] });

    const second = await ready(account, secondId);
    expect(second.position).toBe(1);
    // Finished, the first leads on to the second, and the second back to the first. The second is the last, and not finished, so it leads on to nothing.
    expect(await ready(account, firstId)).toMatchObject({ previousLessonId: null, nextLessonId: secondId });
    expect(second).toMatchObject({ previousLessonId: firstId, nextLessonId: null });
    expect(asked[1]).toMatchObject({ position: 1, taught: ['What "One" taught.'], difficulty: 'beginner' });

    const me = await getMe(account);
    expect(me).toMatchObject({ xp: 10 + 10 + 75 + 5, streak: 1, tier: 'free', coursesUnderWay: 1, courseLimit: 3 });
  });

  it('pitches the next lesson down after a run of wrong answers', async () => {
    const db = await getDb();
    const tough = await createCourse(account, { topic: 'Knots', difficulty: 'intermediate' }, 'free');
    const view = await ready(account, tough.lessons[0]!.id);
    const check = view.segments[4]!.questions;
    await submitAnswer(account, { questionId: check[0]!.id, selectedIndex: 0 });
    await submitAnswer(account, { questionId: check[1]!.id, answerText: 'no idea' });
    // Two more wrong answers in the course, so there are enough to go on.
    const [segmentRow] = await db.select({ segmentId: question.segmentId }).from(question).where(eq(question.uuid, check[0]!.id));
    const extra = await db
      .insert(question)
      .values([3, 4].map((position) => ({ segmentId: segmentRow!.segmentId, position, kind: 'mcq' as const, prompt: 'Extra?', options: ['a', 'b'], correctIndex: 1 })))
      .returning({ uuid: question.uuid });
    for (const { uuid } of extra) await submitAnswer(account, { questionId: uuid, selectedIndex: 0 });

    const done = await completeLesson(account, tough.lessons[0]!.id);
    expect(done.score).toBe(0);
    const next = await ready(account, tough.lessons[1]!.id);
    expect(next.pacingReason).toContain('slows down');
    expect(asked.at(-1)).toMatchObject({ difficulty: 'beginner' });
    expect(asked.at(-1)?.pacing).toContain('smaller step');
    await deleteCourse(account, tough.id);
    expect(await listCourses(account)).toHaveLength(1);
  });

  it('brings a question back when it is due, and schedules it on', async () => {
    expect((await getReviewQueue(account)).due).toHaveLength(0);
    const tomorrow = new Date(Date.now() + 25 * 60 * 60 * 1000);
    const queue = await getReviewQueue(account, tomorrow);
    expect(queue.due).toHaveLength(2);
    expect(queue.due[0]).toMatchObject({ courseTitle: 'Bread', lessonTitle: 'One' });

    const card = queue.due.find((item) => item.question.kind === 'mcq')!;
    const result = await gradeReview(account, { cardId: card.cardId, selectedIndex: 1, responseMs: 9000 }, tomorrow);
    expect(result).toMatchObject({ correct: true, intervalDays: 6 });
    expect(await refusal(gradeReview(other, { cardId: card.cardId, selectedIndex: 1 }, tomorrow))).toBe('not_found');
    expect((await getReviewQueue(account, tomorrow)).due).toHaveLength(1);
  });

  it('limits a free account and lets Pro past', async () => {
    await createCourse(account, { topic: 'Two', difficulty: 'beginner' }, 'free');
    await createCourse(account, { topic: 'Three', difficulty: 'beginner' }, 'free');
    expect(await refusal(createCourse(account, { topic: 'Four', difficulty: 'beginner' }, 'free'))).toBe('course_limit');
    const db = await getDb();
    await db.insert(subscription).values({ userId: account.id, stripeCustomerId: 'cus_test', status: 'active' });
    expect((await getMe(account)).tier).toBe('pro');
    await createCourse(account, { topic: 'Four', difficulty: 'beginner' }, 'pro');
    expect(await listCourses(account)).toHaveLength(4);
  });

  it('reports progress and says there is no writer when there is none', async () => {
    const progress = await getProgress(account);
    expect(progress.lessonsCompleted).toBe(1);
    expect(progress.days).toHaveLength(14);
    expect(progress.days.at(-1)?.lessons).toBe(1);
    expect(progress.badges.find((badge) => badge.slug === 'first-flush')?.status).toBe('earned');
    expect(progress.badges.find((badge) => badge.slug === 'took-a-seat')?.status).toBe('earned');
    // New for three days from joining, and not after: the pages hold back what is still nothing only that long.
    expect(progress.me.settling).toBe(true);
    expect((await getMe(account, new Date(Date.now() + SETTLING_MS + 60_000))).settling).toBe(false);
    // With the stand-in gone there is no model key at all.
    useWriter(null);
    expect(await refusal(createCourse(other, { topic: 'Anything', difficulty: 'beginner' }, 'free'))).toBe('no_writer');
  });

  it('marks a lesson failed when its writer fails, and writes it when asked again', async () => {
    let fail = true;
    const flaky: LessonWriter = {
      outline: writer.outline,
      lesson: async (request) => {
        if (fail) throw new Error('The model is down.');
        return written(request);
      },
    };
    useWriter({ writer: flaky, model: 'flaky' });
    const course = await createCourse(other, { topic: 'Flaky', difficulty: 'beginner' }, 'free');
    const id = course.lessons[0]!.id;
    const db = await getDb();
    for (let tries = 0; tries < 50; tries += 1) {
      const [row] = await db.select({ status: lesson.status }).from(lesson).where(eq(lesson.uuid, id));
      if (row?.status === 'failed') break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    // Asking again without saying so leaves it failed: a page that polls must not hammer a model that is down.
    expect((await getLessonView(other, id)).status).toBe('failed');
    fail = false;
    const view = await getLessonView(other, id, true);
    expect(view.status).toBe('ready');
    expect(view.segments).toHaveLength(5);
  });
});

// A learner who thinks a wrong mark was wrong asks for a second look. The
// second marker is a stand-in that says whatever the test tells it to.
describe('a second look at a wrong mark', () => {
  let learner: SignedInUser;
  let firstId: string;
  let secondId: string;
  let says: boolean | null = null;

  beforeAll(async () => {
    useWriter({ writer, model: 'stand-in' });
    useSecondMarker(async () => (says === null ? null : { feedback: says ? 'You had it.' : 'The gas is missing.', correct: says, score: says ? 5 : 1 }));
    learner = await addUser('appeals@example.com');
    const course = await createCourse(learner, { topic: 'Dough', difficulty: 'beginner' }, 'free');
    firstId = course.lessons[0]!.id;
    secondId = course.lessons[1]!.id;
  });

  it('is offered on a written answer marked wrong, and on nothing else', async () => {
    const [mcq, writtenQuestion] = (await ready(learner, firstId)).segments[4]!.questions;
    const chosen = await submitAnswer(learner, { questionId: mcq!.id, selectedIndex: 0 });
    expect(chosen).toMatchObject({ correct: false, appealId: null });

    const wrote = await submitAnswer(learner, { questionId: writtenQuestion!.id, answerText: 'no idea at all' });
    expect(wrote).toMatchObject({ correct: false, xp: 2, appeal: null });
    expect(wrote.appealId).toBeTruthy();
    // It is still on offer when the lesson is opened again.
    expect((await ready(learner, firstId)).segments[4]!.questions[1]!.answered?.appealId).toBe(wrote.appealId);

    expect(await refusal(appealAnswer(other, { id: wrote.appealId! }))).toBe('not_found');
    // With nobody to look, the first mark stands and the offer stays open.
    expect(await refusal(appealAnswer(learner, { id: wrote.appealId! }))).toBe('no_marker');

    says = false;
    const kept = await appealAnswer(learner, { id: wrote.appealId! });
    expect(kept).toMatchObject({ correct: false, appeal: 'kept', appealId: null, feedback: 'The gas is missing.', xp: 0 });
    // One to an answer.
    says = true;
    expect(await refusal(appealAnswer(learner, { id: wrote.appealId! }))).toBe('no_appeal');
  });

  it('changes the mark, and puts right what hung on it', async () => {
    await completeLesson(learner, firstId);
    const [mcq, writtenQuestion] = (await ready(learner, secondId)).segments[4]!.questions;
    await submitAnswer(learner, { questionId: mcq!.id, selectedIndex: 1 });
    const wrote = await submitAnswer(learner, { questionId: writtenQuestion!.id, answerText: 'bubbles get stuck in the stretchy bit' });
    expect(wrote.correct).toBe(false);
    expect((await completeLesson(learner, secondId)).score).toBe(50);
    const before = (await getMe(learner)).xp;

    const changed = await appealAnswer(learner, { id: wrote.appealId! });
    expect(changed).toMatchObject({ correct: true, appeal: 'changed', appealId: null, feedback: 'You had it.', xp: 8 });
    expect((await getMe(learner)).xp).toBe(before + 8);

    const db = await getDb();
    const [progress] = await db
      .select({ score: lessonProgress.score })
      .from(lessonProgress)
      .innerJoin(lesson, eq(lesson.id, lessonProgress.lessonId))
      .where(eq(lesson.uuid, secondId));
    expect(progress?.score).toBe(100);
    const [card] = await db
      .select({ interval: reviewCard.interval, lapses: reviewCard.lapses })
      .from(reviewCard)
      .innerJoin(question, eq(question.id, reviewCard.questionId))
      .where(eq(question.uuid, writtenQuestion!.id));
    expect(card).toEqual({ interval: 1, lapses: 0 });
  });

  it('takes a second look at a review answer, and schedules the card as a right one', async () => {
    const soon = new Date(Date.now() + 60 * 60 * 1000);
    const due = (await getReviewQueue(learner, soon)).due.find((item) => item.question.kind !== 'mcq')!;
    const missed = await gradeReview(learner, { cardId: due.cardId, answerText: 'something about bubbles' }, soon);
    expect(missed).toMatchObject({ correct: false, intervalDays: 0 });
    expect(missed.appealId).toBeTruthy();

    const changed = await appealAnswer(learner, { id: missed.appealId! }, soon);
    expect(changed).toMatchObject({ correct: true, appeal: 'changed', xp: 5, intervalDays: 1 });
    expect(await refusal(appealAnswer(learner, { id: missed.appealId! }, soon))).toBe('no_appeal');
  });
});

// What learners think of a lesson, and who gets to read it.
describe('what learners say about a lesson', () => {
  let learner: SignedInUser;
  let boss: SignedInUser;
  let lessonId: string;

  beforeAll(async () => {
    useWriter({ writer, model: 'stand-in' });
    learner = await addUser('thumbs@example.com');
    // The address the test settings name as running the site.
    boss = await addUser('boss@example.com');
    lessonId = (await createCourse(learner, { topic: 'Crust', difficulty: 'beginner' }, 'free')).lessons[0]!.id;
    await ready(learner, lessonId);
  });

  it('keeps one word to a lesson from each learner, and changes it when more is said', async () => {
    expect((await ready(learner, lessonId)).feedback).toBeNull();
    expect(await saveFeedback(learner, lessonId, { helpful: false })).toEqual({ helpful: false, rating: null, comment: null });
    expect(await saveFeedback(learner, lessonId, { comment: 'Too easy.' })).toEqual({ helpful: false, rating: null, comment: 'Too easy.' });
    expect(await saveFeedback(learner, lessonId, { helpful: true })).toEqual({ helpful: true, rating: null, comment: 'Too easy.' });
    expect((await ready(learner, lessonId)).feedback).toEqual({ helpful: true, rating: null, comment: 'Too easy.' });
  });

  it('takes a mark out of ten only from whoever runs the site', async () => {
    expect((await getMe(learner)).admin).toBe(false);
    expect((await getMe(boss)).admin).toBe(true);
    expect(await refusal(saveFeedback(learner, lessonId, { rating: 9 }))).toBe('not_allowed');
    // Not about somebody else's lesson, though, whoever is asking.
    expect(await refusal(saveFeedback(boss, lessonId, { rating: 9 }))).toBe('not_found');
    const own = (await createCourse(boss, { topic: 'Crumb', difficulty: 'beginner' }, 'free')).lessons[0]!.id;
    await ready(boss, own);
    expect(await saveFeedback(boss, own, { rating: 4, comment: 'Flat.' })).toEqual({ helpful: null, rating: 4, comment: 'Flat.' });
  });

  it('shows it all to whoever runs the site, and to nobody else', async () => {
    expect(await refusal(feedbackReport(learner))).toBe('not_found');
    const report = await feedbackReport(boss);
    expect(report).toMatchObject({ thumbsUp: 1, thumbsDown: 0, averageRating: 4 });
    expect(report.entries.map((entry) => [entry.courseTitle, entry.fromAdmin, entry.comment]).sort()).toEqual([
      ['Crumb', true, 'Flat.'],
      ['Crust', false, 'Too easy.'],
    ]);
    // Who said it does not leave the server.
    expect(JSON.stringify(report)).not.toContain('@example.com');
  });
});

// How the lessons are written is the reader's choice, and it goes with the account.
describe('how a reader likes lessons written', () => {
  let learner: SignedInUser;
  let firstId: string;
  let secondId: string;

  beforeAll(async () => {
    useWriter({ writer, model: 'stand-in' });
    learner = await addUser('depth@example.com');
    const course = await createCourse(learner, { topic: 'Rye', difficulty: 'beginner' }, 'free');
    firstId = course.lessons[0]!.id;
    secondId = course.lessons[1]!.id;
  });

  it('writes in the units of where the reader is, told with the course when it is asked for', async () => {
    const abroad = await addUser('paris@example.com');
    const there = await createCourse(abroad, { topic: 'Bridges', difficulty: 'beginner', timeZone: 'Europe/Paris' }, 'free');
    expect((await getMe(abroad)).timeZone).toBe('Europe/Paris');
    await ready(abroad, there.lessons[0]!.id);
    expect(asked.at(-1)?.units).toBe('metric');
    const home = await addUser('austin@example.com');
    const here = await createCourse(home, { topic: 'Bridges', difficulty: 'beginner', timeZone: 'America/Chicago' }, 'free');
    await ready(home, here.lessons[0]!.id);
    expect(asked.at(-1)?.units).toBe('us');
  });

  it('is the encyclopedia kind until they say otherwise', async () => {
    expect((await getMe(learner)).depth).toBe('fuller');
    await ready(learner, firstId);
    expect(asked.at(-1)?.depth).toBe('fuller');
  });

  it('rewrites a lesson not yet answered, and leaves one that has been', async () => {
    const [mcq] = (await ready(learner, firstId)).segments[4]!.questions;
    await submitAnswer(learner, { questionId: mcq!.id, selectedIndex: 1 });
    await completeLesson(learner, firstId);
    await ready(learner, secondId);
    const before = asked.length;

    await chooseDepth(learner.id, 'deep');
    expect((await getMe(learner)).depth).toBe('deep');

    // The first has been done: it stays as it was written.
    await ready(learner, firstId);
    expect(asked.length).toBe(before);
    // The second was only waiting to be read: it is written again, the new way.
    await ready(learner, secondId);
    expect(asked.length).toBe(before + 1);
    expect(asked.at(-1)).toMatchObject({ position: 1, depth: 'deep' });
  });

  it('writes a course the way picked as it was started, and leaves the usual way alone', async () => {
    const course = await createCourse(learner, { topic: 'Spelt', difficulty: 'beginner', depth: 'fuller' }, 'free');
    expect((await getMe(learner)).depth).toBe('deep');
    await ready(learner, course.lessons[0]!.id);
    expect(asked.at(-1)).toMatchObject({ position: 0, depth: 'fuller' });
  });

  it('starts a course the usual way when nothing is picked', async () => {
    const course = await createCourse(learner, { topic: 'Oats', difficulty: 'beginner' }, 'free');
    await ready(learner, course.lessons[0]!.id);
    expect(asked.at(-1)).toMatchObject({ position: 0, depth: 'deep' });
  });

  it('takes a change to the usual way into every course, whatever each was started with', async () => {
    const course = await createCourse(learner, { topic: 'Barley', difficulty: 'beginner', depth: 'fuller' }, 'pro');
    const first = course.lessons[0]!.id;
    await ready(learner, first);
    const before = asked.length;
    await chooseDepth(learner.id, 'quick');
    await ready(learner, first);
    expect(asked.length).toBe(before + 1);
    expect(asked.at(-1)).toMatchObject({ position: 0, depth: 'quick' });
  });
});

// A lesson written like a textbook is one page, with its questions at the end.
// The wait between lessons was all of the next one's writing, since it was begun only as this one was finished.
describe('the next lesson, written while this one is read', () => {
  const statusOf = async (uuid: string) => {
    const db = await getDb();
    const [row] = await db.select({ status: lesson.status }).from(lesson).where(eq(lesson.uuid, uuid)).limit(1);
    return row?.status;
  };

  it('is begun once this one is there to read, and is ready before this one is finished', async () => {
    const reader = await addUser('ahead@example.com');
    const made = await createCourse(reader, { topic: 'Tides', difficulty: 'beginner' }, 'free');
    const [first, second] = made.lessons.map((entry) => entry.id);
    await ready(reader, first!);
    expect(await statusOf(second!)).toBe('pending');

    expect(await writeNextAhead(reader, first!)).toEqual({ started: true });
    for (let tries = 0; tries < 50 && (await statusOf(second!)) !== 'ready'; tries += 1) await new Promise((resolve) => setTimeout(resolve, 20));
    expect(await statusOf(second!)).toBe('ready');
    // It was told what the first lesson left its reader knowing, as it would have been written after it.
    expect(asked.at(-1)).toMatchObject({ position: 1 });
    expect(asked.at(-1)?.taught.length).toBe(1);

    // Asked again, nothing more is written.
    const before = asked.length;
    expect(await writeNextAhead(reader, first!)).toEqual({ started: false });
    expect(asked.length).toBe(before);
  });

  it('does nothing for a lesson not yet written, for the last lesson, or for somebody else\'s', async () => {
    const reader = await addUser('ahead-two@example.com');
    const made = await createCourse(reader, { topic: 'Tides again', difficulty: 'beginner' }, 'free');
    const last = made.lessons.at(-1)!.id;
    // Not written itself yet, so there is nothing for the one after it to build on; and there is none after it.
    expect(await writeNextAhead(reader, last)).toEqual({ started: false });
    expect(await statusOf(last)).toBe('pending');
    const stranger = await addUser('ahead-stranger@example.com');
    await expect(writeNextAhead(stranger, made.lessons[0]!.id)).rejects.toBeInstanceOf(Refused);
  });
});

describe('waiting for a lesson', () => {
  it('says what is being written, where it sits in the course, and how long that usually takes', async () => {
    const reader = await addUser('wait@example.com');
    const made = await createCourse(reader, { topic: 'Tides', difficulty: 'beginner' }, 'free');
    const first = made.lessons[0]!.id;
    const before = await waitFor(reader, first);
    expect(before).toMatchObject({ courseTitle: 'Tides', position: 0, title: 'One', aim: 'Know one.' });
    expect(before.plan.map((entry) => entry.title)).toEqual(made.lessons.map((entry) => entry.title));
    expect(before.usualMs).toBeGreaterThan(0);
    // Asking what to show starts nothing and counts for nothing: nobody else's lesson is told of, either.
    expect(await refusal(waitFor(other, first))).toBe('not_found');

    // Written, the time it took is kept, and a lesson that is there is not being waited for.
    await ready(reader, first);
    const db = await getDb();
    const [row] = await db.select({ took: lesson.wroteMs }).from(lesson).where(eq(lesson.uuid, first));
    expect(row?.took).toBeGreaterThanOrEqual(0);
    expect(await waitFor(reader, first)).toMatchObject({ status: 'ready', elapsedMs: 0 });
  });

  it('goes by the middle of the latest timings once there are enough of them', async () => {
    const reader = await addUser('wait-timed@example.com');
    const made = await createCourse(reader, { topic: 'Clocks', difficulty: 'beginner' }, 'free');
    const db = await getDb();
    await ready(reader, made.lessons[0]!.id);
    const [{ depth }] = await db.select({ depth: lesson.depth }).from(lesson).where(eq(lesson.uuid, made.lessons[0]!.id));
    // Every timed lesson at this depth is given a known time, the newest three included.
    await db.update(lesson).set({ wroteMs: 50_000 }).where(and(eq(lesson.status, 'ready'), eq(lesson.depth, depth!)));
    expect((await waitFor(reader, made.lessons[1]!.id)).usualMs).toBe(50_000);
  });
});

describe('what is put by for later', () => {
  /** Answers every question of a lesson and finishes it. */
  async function finish(who: SignedInUser, lessonId: string) {
    const view = await ready(who, lessonId);
    for (const part of view.segments) for (const each of part.questions) await submitAnswer(who, each.kind === 'mcq' ? { questionId: each.id, selectedIndex: 1 } : { questionId: each.id, answerText: 'Yeast makes gas that gluten traps.' });
    return completeLesson(who, lessonId);
  }

  it('keeps a topic once, however it is spelled, and takes it off when a course is started on it', async () => {
    const reader = await addUser('list@example.com');
    await keepForLater(reader, { topic: 'International Phonetic Alphabet', note: 'A set of symbols with one sign for each sound.' });
    await keepForLater(reader, { topic: '  international phonetic alphabet ' });
    const list = await listFor(reader);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ topic: 'International Phonetic Alphabet', note: 'A set of symbols with one sign for each sound.', lesson: null });
    // Nobody else sees it, or can take it off.
    expect(await listFor(other)).toEqual([]);
    await dropFromList(other, list[0]!.id);
    expect(await listFor(reader)).toHaveLength(1);

    await createCourse(reader, { topic: 'international phonetic alphabet', difficulty: 'beginner' }, 'free');
    expect(await listFor(reader)).toEqual([]);
  });

  it('keeps a finished lesson to come back to, until it has been read through again', async () => {
    const reader = await addUser('list-lesson@example.com');
    const made = await createCourse(reader, { topic: 'Knots', difficulty: 'beginner' }, 'free');
    const first = made.lessons[0]!.id;
    // Not before it is finished: until then it is simply the next lesson.
    await ready(reader, first);
    expect(await refusal(keepForLater(reader, { lessonId: first }))).toBe('not_finished');
    // Nor somebody else's.
    expect(await refusal(keepForLater(other, { lessonId: first }))).toBe('not_found');

    await finish(reader, first);
    await keepForLater(reader, { lessonId: first });
    await keepForLater(reader, { lessonId: first });
    const list = await listFor(reader);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ topic: null, lesson: { id: first, title: 'One', courseTitle: 'Knots' } });
    expect((await getLessonView(reader, first)).listed).toBe(true);

    // Finished a second time, it has been come back to.
    await completeLesson(reader, first);
    expect(await listFor(reader)).toEqual([]);
    expect((await getLessonView(reader, first)).listed).toBe(false);
  });

  it('takes one thing off and leaves the rest', async () => {
    const reader = await addUser('list-drop@example.com');
    await keepForLater(reader, { topic: 'Tea' });
    await keepForLater(reader, { topic: 'Coffee' });
    const [latest] = await listFor(reader);
    expect(latest?.topic).toBe('Coffee');
    await dropFromList(reader, latest!.id);
    expect((await listFor(reader)).map((entry) => entry.topic)).toEqual(['Tea']);
  });

  it('tells a finished lesson again another way, once, and keeps what the first telling earned', async () => {
    const reader = await addUser('again@example.com');
    const made = await createCourse(reader, { topic: 'Sourdough', difficulty: 'beginner' }, 'free');
    const first = made.lessons[0]!.id;
    await ready(reader, first);
    // Only once it has been read to its end.
    expect(await refusal(tellAgain(reader, first))).toBe('not_finished');
    const done = await finish(reader, first);
    const xp = (await getMe(reader)).xp;
    const before = await getLessonView(reader, first);

    expect(await tellAgain(reader, first)).toEqual({ status: 'ready' });
    // The writer was told this is a second telling.
    expect(asked.at(-1)).toMatchObject({ position: 0, again: true });
    const after = await getLessonView(reader, first);
    expect(after).toMatchObject({ status: 'ready', completed: true, retold: true, place: null });
    // New questions, none of them answered; the old score and XP stand.
    const ids = (view: typeof after) => view.segments.flatMap((part) => part.questions.map((each) => each.id));
    expect(ids(after).some((id) => ids(before).includes(id))).toBe(false);
    expect(after.segments.flatMap((part) => part.questions).every((each) => each.answered === null)).toBe(true);
    expect((await getMe(reader)).xp).toBe(xp);
    expect((await getCourse(reader, made.id)).lessons[0]).toMatchObject({ completed: true, score: done.score });

    // Once is all: a third telling is refused, and so is anybody else's asking.
    expect(await refusal(tellAgain(reader, first))).toBe('told_twice');
    expect(await refusal(tellAgain(other, first))).toBe('not_found');
  });
});

describe('a chapter', () => {
  let learner: SignedInUser;
  const reading = (title: string) => ({ title, type: 'mechanism' as const, body: 'A good many words about it.', questions: [] });
  const asking = { title: 'Questions', type: 'check' as const, body: '', questions: [{ type: 'mcq' as const, prompt: 'Which?', options: ['This', 'That'], correctIndex: 0, explanation: 'This.' }] };

  beforeAll(async () => {
    learner = await addUser('chapter@example.com');
  });

  it('is what a lesson at textbook depth is shown as, when it was written as one', async () => {
    useWriter({ writer: { ...writer, lesson: async () => ({ title: 'One', estMinutes: 9, takeaway: 'It.', segments: [reading('What it is'), reading('Why'), asking] }) }, model: 'stand-in' });
    const course = await createCourse(learner, { topic: 'Chapters', difficulty: 'beginner', depth: 'deep' }, 'pro');
    const view = await ready(learner, course.lessons[0]!.id);
    expect(view.format).toBe('chapter');
  });

  it('is still read in steps when it was written the old way, with a question part way through', async () => {
    const guess = { title: 'Guess', type: 'predict' as const, body: 'Suppose.', questions: asking.questions };
    const reveal = { title: 'So', type: 'reveal' as const, body: 'Thus.', questions: [] };
    useWriter({ writer: { ...writer, lesson: async () => ({ title: 'One', estMinutes: 9, takeaway: 'It.', segments: [reading('What it is'), guess, reveal, asking] }) }, model: 'stand-in' });
    const course = await createCourse(learner, { topic: 'Old chapters', difficulty: 'beginner', depth: 'deep' }, 'pro');
    expect((await ready(learner, course.lessons[0]!.id)).format).toBe('steps');
  });

  it('is never what a quick lesson is shown as', async () => {
    useWriter({ writer: { ...writer, lesson: async () => ({ title: 'One', estMinutes: 3, takeaway: 'It.', segments: [reading('What it is'), asking] }) }, model: 'stand-in' });
    const course = await createCourse(learner, { topic: 'Quick ones', difficulty: 'beginner', depth: 'quick' }, 'pro');
    expect((await ready(learner, course.lessons[0]!.id)).format).toBe('steps');
  });

  it('keeps the part a reader was on with their account, and gives it back', async () => {
    useWriter({ writer, model: 'stand-in' });
    const course = await createCourse(learner, { topic: 'Places', difficulty: 'beginner' }, 'pro');
    const id = course.lessons[0]!.id;
    expect((await ready(learner, id)).place).toBeNull();
    await keepPlace(learner, id, 2);
    await keepPlace(learner, id, 3);
    expect((await ready(learner, id)).place).toBe(3);
    // Somebody else's lesson has no place to keep.
    const other = await addUser('place-other@example.com');
    await expect(keepPlace(other, id, 1)).rejects.toThrow();
  });

  it('plans the course knowing how it will be written', async () => {
    const planned: (string | undefined)[] = [];
    useWriter({ writer: { ...writer, outline: async (request) => (planned.push(request.depth), writer.outline(request)) }, model: 'stand-in' });
    await createCourse(learner, { topic: 'Planning', difficulty: 'beginner', depth: 'deep' }, 'pro');
    expect(planned).toEqual(['deep']);
  });
});

// What a course leaves for a desk is said where its reader will see it.
describe('a course that says what it leaves out', () => {
  let learner: SignedInUser;
  const said = 'This course is about why calculus works. Long problems are for a desk.';

  beforeAll(async () => {
    learner = await addUser('scope@example.com');
  });

  it('carries the planner\'s note on the course and on its first lesson only', async () => {
    useWriter({ writer: { ...writer, outline: async (request) => ({ ...(await writer.outline(request)), scope: said }) }, model: 'stand-in' });
    const course = await createCourse(learner, { topic: 'Advanced calculus', difficulty: 'beginner' }, 'pro');
    expect(course.scope).toBe(said);
    expect((await getCourse(learner, course.id)).scope).toBe(said);
    expect((await ready(learner, course.lessons[0]!.id)).scope).toBe(said);
  });

  it('says nothing for a course that fits as it is', async () => {
    useWriter({ writer, model: 'stand-in' });
    const course = await createCourse(learner, { topic: 'Why the sky is blue', difficulty: 'beginner' }, 'pro');
    expect(course.scope).toBeNull();
    expect((await ready(learner, course.lessons[0]!.id)).scope).toBeNull();
  });
});

// A learner's own picture, kept in the database.
describe('a picture of their own', () => {
  // The first bytes of each kind, and enough after them to be going on with.
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
  const webp = new Uint8Array([0x52, 0x49, 0x46, 0x46, 9, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2]);
  let learner: SignedInUser;

  beforeAll(async () => {
    learner = await addUser('picture@example.com');
  });

  it('tells a picture by how it begins, not by what it is called', () => {
    expect(pictureKind(png)).toBe('image/png');
    expect(pictureKind(jpeg)).toBe('image/jpeg');
    expect(pictureKind(webp)).toBe('image/webp');
    expect(pictureKind(new TextEncoder().encode('<svg onload="alert(1)">'))).toBeNull();
    expect(pictureKind(new TextEncoder().encode('RIFF....WAVE'))).toBeNull();
    expect(pictureKind(new Uint8Array())).toBeNull();
  });

  it('is nothing until one is given', async () => {
    expect((await getMe(learner)).avatar).toBeNull();
    expect(await readAvatar(learner)).toBeNull();
  });

  it('is kept, and given back byte for byte', async () => {
    const { avatar } = await keepAvatar(learner, webp);
    expect(avatar).toMatch(/^\/api\/avatar\?v=\d+$/);
    expect((await getMe(learner)).avatar).toBe(avatar);
    const kept = await readAvatar(learner);
    expect(kept?.mime).toBe('image/webp');
    expect([...kept!.bytes]).toEqual([...webp]);
  });

  it('is replaced by the next one, at a new address', async () => {
    const before = (await getMe(learner)).avatar;
    await new Promise((resolve) => setTimeout(resolve, 5));
    await keepAvatar(learner, jpeg);
    expect((await getMe(learner)).avatar).not.toBe(before);
    expect((await readAvatar(learner))?.mime).toBe('image/jpeg');
  });

  it('is never anybody else\'s', async () => {
    const other = await addUser('picture-other@example.com');
    expect(await readAvatar(other)).toBeNull();
    expect((await getMe(other)).avatar).toBeNull();
  });

  it('is refused when it is not a picture, is empty, or is too big', async () => {
    await expect(keepAvatar(learner, new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>'))).rejects.toMatchObject({ code: 'not_a_picture' });
    await expect(keepAvatar(learner, new Uint8Array())).rejects.toMatchObject({ code: 'no_picture' });
    const huge = new Uint8Array(AVATAR_MAX_BYTES + 1);
    huge.set(png);
    await expect(keepAvatar(learner, huge)).rejects.toMatchObject({ code: 'too_big' });
    // What was there is still there.
    expect((await readAvatar(learner))?.mime).toBe('image/jpeg');
  });

  it('can be taken away again', async () => {
    await removeAvatar(learner);
    expect((await getMe(learner)).avatar).toBeNull();
    expect(await readAvatar(learner)).toBeNull();
  });
});

// A day is the reader's own day, once their browser has said where they are.
describe('days counted where the reader is', () => {
  // Eight in the evening in Chicago on the 2nd: already the 3rd in UTC.
  const evening = new Date('2026-12-03T02:00:00Z');
  let learner: SignedInUser;

  beforeAll(async () => {
    useWriter({ writer, model: 'stand-in' });
    learner = await addUser('zone@example.com');
  });

  it('counts in UTC until a time zone is known', async () => {
    await touchStreak(learner.id, evening);
    const db = await getDb();
    const [row] = await db.select().from(learnerTable).where(eq(learnerTable.userId, learner.id));
    expect(row?.lastActiveDay).toBe('2026-12-03');
    expect((await getMe(learner, evening)).timeZone).toBeNull();
  });

  it('moves the last day to the reader\'s own when the zone is first said', async () => {
    const db = await getDb();
    // When they last earned anything: that same evening.
    await db.update(xpEvent).set({ createdAt: evening }).where(eq(xpEvent.userId, learner.id));
    await chooseTimeZone(learner.id, 'America/Chicago');
    const [row] = await db.select().from(learnerTable).where(eq(learnerTable.userId, learner.id));
    expect(row).toMatchObject({ timeZone: 'America/Chicago', lastActiveDay: '2026-12-02', streak: 1 });
    const me = await getMe(learner, evening);
    expect(me).toMatchObject({ timeZone: 'America/Chicago', doneToday: true, streak: 1 });
  });

  it('grows the streak the next morning, though UTC never changed day', async () => {
    // Nine the next morning in Chicago: still the 3rd in UTC.
    const morning = new Date('2026-12-03T15:00:00Z');
    expect((await getMe(learner, morning)).doneToday).toBe(false);
    expect(await touchStreak(learner.id, morning)).toMatchObject({ streak: 2, grew: true });
  });

  it('charts fourteen of the reader\'s own days, ending today', async () => {
    const morning = new Date('2026-12-03T15:00:00Z');
    const progress = await getProgress(learner, morning);
    expect(progress.days).toHaveLength(14);
    expect(progress.days.at(-1)?.day).toBe('2026-12-03');
    expect(progress.days[0]?.day).toBe('2026-11-20');
    // The evening before, the same reader's today was the 2nd.
    expect((await getProgress(learner, evening)).days.at(-1)?.day).toBe('2026-12-02');
  });
});

// A lesson that does not get written says why, to whoever runs the site and to nobody else.
describe('a lesson that was not written', () => {
  const why = 'Try 1: Unexpected token. Try 2: Anthropic answered 529.';
  const broken = { ...writer, lesson: () => Promise.reject(new Error(why)) };

  async function settled(who: SignedInUser, lessonId: string) {
    for (let tries = 0; tries < 50; tries += 1) {
      const view = await getLessonView(who, lessonId);
      if (view.status === 'ready' || view.status === 'failed') return view;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error('The lesson never settled.');
  }

  it('keeps the reason, shows it only to whoever runs the site, and clears it once written', async () => {
    // One of the addresses the test settings name as running the site.
    const chief = await addUser('chief@example.com');
    const learner = await addUser('unlucky@example.com');

    useWriter({ writer: broken, model: 'stand-in' });
    const theirs = (await createCourse(learner, { topic: 'Oats', difficulty: 'beginner' }, 'free')).lessons[0]!.id;
    const own = (await createCourse(chief, { topic: 'Bran', difficulty: 'beginner' }, 'free')).lessons[0]!.id;
    expect(await settled(learner, theirs)).toMatchObject({ status: 'failed', failure: null });
    expect(await settled(chief, own)).toMatchObject({ status: 'failed', failure: why });

    useWriter({ writer, model: 'stand-in' });
    await getLessonView(chief, own, true);
    expect(await settled(chief, own)).toMatchObject({ status: 'ready', failure: null });
  });

  describe('finishing without being marked', () => {
    /** A new learner with a course of their own, and its first lesson written. */
    async function begin(email: string, quiz?: boolean) {
      const who = await addUser(email);
      const made = await createCourse(who, { topic: `Bread for ${email}`, difficulty: 'beginner', ...(quiz === undefined ? {} : { quiz }) }, 'free');
      const lessonId = made.nextLessonId!;
      return { who, lessonId, view: await ready(who, lessonId) };
    }

    it('will not finish a lesson unmarked unless it is asked to', async () => {
      const { who, lessonId } = await begin('unasked@example.com');
      // Finished with nothing answered and no word about skipping, the questions count as wrong, as they always did.
      expect(await completeLesson(who, lessonId)).toMatchObject({ score: 0, correct: 0, total: 2, unscored: false });
    });

    it('finishes a lesson whose questions were skipped, with no score, no bonus and nothing for Review', async () => {
      const { who, lessonId } = await begin('skipper@example.com');
      const done = await completeLesson(who, lessonId, new Date(), { skip: true });
      // What any finished lesson earns, and a day on the streak. No mastery bonus, and no badge for a clean sheet.
      expect(done).toMatchObject({ unscored: true, correct: 0, total: 0, xp: 50 + 5, streakGrew: true });
      expect(done.badges.map((badge) => badge.slug)).toEqual(['first-flush']);
      const db = await getDb();
      expect(await db.$count(reviewCard, eq(reviewCard.userId, who.id))).toBe(0);
      expect((await learnerStats(who.id)).perfectLessons).toBe(0);
    });

    it('scores what was tried among itself when the rest was skipped', async () => {
      const { who, lessonId, view } = await begin('half@example.com');
      const first = view.segments.find((part) => part.title === 'Check')!.questions[0]!;
      await submitAnswer(who, { questionId: first.id, selectedIndex: 1 });
      const done = await completeLesson(who, lessonId, new Date(), { skip: true });
      expect(done).toMatchObject({ unscored: true, correct: 1, total: 1, xp: 50 + 5 });
      expect((await learnerStats(who.id)).perfectLessons).toBe(0);
    });

    it('takes skip as nothing when every question was answered', async () => {
      const { who, lessonId, view } = await begin('thorough@example.com');
      const [mcqAsked, writtenAsked] = view.segments.find((part) => part.title === 'Check')!.questions;
      await submitAnswer(who, { questionId: mcqAsked!.id, selectedIndex: 1 });
      await submitAnswer(who, { questionId: writtenAsked!.id, answerText: 'the yeast makes gas and gluten traps it' });
      expect(await completeLesson(who, lessonId, new Date(), { skip: true })).toMatchObject({ unscored: false, score: 100, total: 2 });
    });

    it('writes a course asked for without questions as reading alone, and finishes its lessons unmarked', async () => {
      const { who, lessonId, view } = await begin('reader@example.com', false);
      // The writer was told, and what it wrote anyway was taken out: the part that was only questions is gone.
      expect(asked.at(-1)).toMatchObject({ quiz: false });
      expect(view.segments.flatMap((part) => part.questions)).toEqual([]);
      expect(view.segments.map((part) => part.title)).not.toContain('Check');
      expect(view.written).toMatchObject({ quiz: false });
      expect(await completeLesson(who, lessonId)).toMatchObject({ unscored: true, total: 0, xp: 50 + 5 });
      expect((await learnerStats(who.id)).perfectLessons).toBe(0);
    });

    it('keeps or changes the choice when a course is started again another way', async () => {
      const { who, view } = await begin('changer@example.com', false);
      const kept = await restartCourse(who, view.courseId, { difficulty: 'intermediate', depth: 'quick' }, 'free');
      expect((await ready(who, kept.nextLessonId!)).written).toMatchObject({ quiz: false, difficulty: 'intermediate' });
      const changed = await restartCourse(who, kept.id, { difficulty: 'intermediate', depth: 'quick', quiz: true }, 'free');
      const again = await ready(who, changed.nextLessonId!);
      expect(again.written).toMatchObject({ quiz: true });
      expect(again.segments.map((part) => part.title)).toContain('Check');
    });
  });
});
