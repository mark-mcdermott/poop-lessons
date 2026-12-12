import { z } from 'zod';
import type { Badge } from './badges';
import { DEPTHS, DIFFICULTIES, TOPIC_MAX_LENGTH, type Depth, type Difficulty, type LessonFormat, type QuestionKind, type SegmentKind, type Subject } from './generation';
import { isTimeZone, type LevelProgress } from './learning';
import type { Tier } from './plan';
import type { SceneView } from './scenes';

// What the page and the server say to each other. Every id here is a row's
// uuid: a row's number never leaves the server.

// ---- Requests ------------------------------------------------------------------

export const createCourseRequestSchema = z.object({
  topic: z.string().trim().min(2).max(TOPIC_MAX_LENGTH),
  difficulty: z.enum(DIFFICULTIES).default('beginner'),
  /** How the reader likes it written. Given, it becomes the account's choice from here on. */
  depth: z.enum(DEPTHS).optional(),
  /** Whether the lessons should end in questions. Left out, they do. */
  quiz: z.boolean().optional(),
  /**
   * The time zone of whoever is asking, as their browser has it. A guest's first course is asked for the moment
   * they begin, before the page has had a chance to say where they are, and the units of its lessons go by it.
   */
  timeZone: z.string().max(64).refine(isTimeZone, 'That is not a time zone.').optional(),
});

/** Starting a course again, written another way: for how much its reader knows, and how they like to read. */
export const restartCourseRequestSchema = z.object({
  difficulty: z.enum(DIFFICULTIES),
  depth: z.enum(DEPTHS),
  /** Whether the lessons should end in questions. Left out, the course keeps what it had. */
  quiz: z.boolean().optional(),
  /** The topic put another way, for somebody who mistyped it or sent it too soon. Left out, the course keeps the one it had. */
  topic: z.string().trim().min(2).max(TOPIC_MAX_LENGTH).optional(),
});
export type RestartCourseRequest = z.infer<typeof restartCourseRequestSchema>;

/** What an account can choose about its lessons. */
/** Either or both: how lessons are written, and the time zone the reader's days are counted in. */
export const preferencesRequestSchema = z
  .object({
    depth: z.enum(DEPTHS).optional(),
    /** How much of a new topic the reader usually knows already: what a new course starts out pitched at. */
    knows: z.enum(DIFFICULTIES).optional(),
    timeZone: z.string().max(64).refine(isTimeZone, 'That is not a time zone.').optional(),
  })
  .refine((asked) => asked.depth !== undefined || asked.knows !== undefined || asked.timeZone !== undefined, 'Nothing to keep.');
export type PreferencesRequest = z.infer<typeof preferencesRequestSchema>;
export type CreateCourseRequest = z.infer<typeof createCourseRequestSchema>;

/**
 * What a reader is shown while a lesson is being written: what it will be
 * about, where it sits in the course, and how far along the wait probably is.
 */
export interface LessonWait {
  courseTitle: string;
  position: number;
  title: string;
  aim: string;
  status: LessonStatus;
  /** How long the writing has been going, in milliseconds. 0 when it has not begun. */
  elapsedMs: number;
  /** How long lessons written this way have lately taken, in milliseconds. A guide, not a promise. */
  usualMs: number;
  /** The course's lessons in order, so the wait can show what is being built. */
  plan: { title: string; aim: string }[];
}

/** How long a line on what a kept topic is may be. */
/** The longest a term can be for a detour to be asked for on it. A term is a name, not a sentence. */
export const DETOUR_TERM_MAX_LENGTH = 80;
/** Asking for a quick lesson on a term met in a lesson. The term must be one that lesson marks as a term. */
export const detourRequestSchema = z.object({ term: z.string().trim().min(1).max(DETOUR_TERM_MAX_LENGTH) });
export type DetourRequest = z.infer<typeof detourRequestSchema>;

export const LIST_NOTE_MAX_LENGTH = 300;
/** How many things one account may have put by at a time. A list longer than this is not being read. */
export const LIST_LIMIT = 60;

/**
 * Putting something by for later: a topic to make a course of some day, with
 * a line on what it is if a lesson gave one, or a lesson to go through again.
 */
export const keepForLaterRequestSchema = z.union([
  z.object({ topic: z.string().trim().min(2).max(TOPIC_MAX_LENGTH), note: z.string().trim().max(LIST_NOTE_MAX_LENGTH).optional() }),
  z.object({ lessonId: z.uuid() }),
]);
export type KeepForLaterRequest = z.infer<typeof keepForLaterRequestSchema>;

/** One thing a learner has put by. */
export interface ListEntry {
  id: string;
  /** A topic to start a course on, or null when this is a lesson to come back to. */
  topic: string | null;
  note: string | null;
  /** The lesson to come back to, or null when this is a topic. */
  lesson: { id: string; title: string; courseTitle: string } | null;
  keptAt: string;
}

const answer = {
  /** For a multiple-choice question. */
  selectedIndex: z.number().int().nonnegative().optional(),
  /** For a written one. */
  answerText: z.string().trim().min(1).max(2000).optional(),
  /** How long the learner took, for telling an easy review from a good one. */
  responseMs: z.number().int().nonnegative().optional(),
};

export const answerRequestSchema = z.object({ questionId: z.uuid(), ...answer });
export type AnswerRequest = z.infer<typeof answerRequestSchema>;

export const reviewRequestSchema = z.object({ cardId: z.uuid(), ...answer });
export type ReviewRequest = z.infer<typeof reviewRequestSchema>;

/**
 * What somebody thought of a lesson. Anything left out is left as it was. The
 * mark out of ten is taken only from whoever runs the site.
 */
export const lessonFeedbackRequestSchema = z.object({
  helpful: z.boolean().optional(),
  rating: z.number().int().min(1).max(10).optional(),
  comment: z.string().trim().max(2000).optional(),
});
export type LessonFeedbackRequest = z.infer<typeof lessonFeedbackRequestSchema>;

/** Where a reader has got to in a lesson: the part they are on, counted from 0. */
export const lessonPlaceRequestSchema = z.object({ at: z.number().int().min(0).max(50) });
export type LessonPlaceRequest = z.infer<typeof lessonPlaceRequestSchema>;

/** Asks for a second look at a written answer that was marked wrong. The id is the one the mark came with. */
export const appealRequestSchema = z.object({ id: z.uuid() });
export type AppealRequest = z.infer<typeof appealRequestSchema>;

// ---- Answers ---------------------------------------------------------------------

export type LessonStatus = 'pending' | 'writing' | 'ready' | 'failed';

export interface LessonSummary {
  id: string;
  position: number;
  title: string;
  aim: string;
  status: LessonStatus;
  estMinutes: number;
  completed: boolean;
  /** Its score when completed, 0 to 100. */
  score: number | null;
  /** Not yet open: the lesson before it is not finished. */
  locked: boolean;
}

export interface CourseSummary {
  id: string;
  topic: string;
  title: string;
  blurb: string;
  /** What the course leaves for time at a desk, said to its reader, when what they asked for goes past short sittings. Null for most. */
  scope: string | null;
  difficulty: Difficulty;
  /** What it comes under, which is also which picture of the professor it has for a cover. */
  subject: Subject;
  lessonsTotal: number;
  lessonsCompleted: number;
  progressPct: number;
  /** The lesson to open next, or null when the course is finished. */
  nextLessonId: string | null;
  /** That lesson's title, for saying what comes next. */
  nextLessonTitle: string | null;
  updatedAt: string;
}

export interface CourseView extends CourseSummary {
  lessons: LessonSummary[];
}

/** A question as the learner sees it: no answer key. */
export interface QuestionView {
  id: string;
  kind: QuestionKind;
  prompt: string;
  options: string[] | null;
  /** What this learner answered before, if they have, with how it was marked. */
  answered: AnswerResult | null;
}

export interface SegmentView {
  id: string;
  kind: SegmentKind;
  title: string;
  body: string;
  /** False for a guess made before the answer was taught. */
  scored: boolean;
  questions: QuestionView[];
}

/** What one learner said about one lesson. */
export interface LessonFeedback {
  /** Thumbs up or down. Null until one is pressed. */
  helpful: boolean | null;
  /** Out of ten, from whoever runs the site. */
  rating: number | null;
  comment: string | null;
}

/** One learner's word on one lesson, as whoever runs the site reads it. */
export interface FeedbackEntry extends LessonFeedback {
  id: string;
  lessonId: string;
  lessonTitle: string;
  courseTitle: string;
  position: number;
  /** The model that wrote the lesson. */
  model: string | null;
  /** How it was written: quick, fuller or deep. Null for one written before there was a choice. */
  depth: Depth | null;
  /** True when it is from somebody who runs the site. */
  fromAdmin: boolean;
  updatedAt: string;
}

export interface FeedbackReport {
  entries: FeedbackEntry[];
  thumbsUp: number;
  thumbsDown: number;
  /** The mean of the marks out of ten, or null when there are none. */
  averageRating: number | null;
}

export interface LessonView {
  id: string;
  courseId: string;
  courseTitle: string;
  position: number;
  lessonsTotal: number;
  /** True for a detour: one short lesson on a term met in another lesson. It has no course round it to show. */
  detour: boolean;
  /** The lesson before this one in its course, to step back to. Null for the first. */
  previousLessonId: string | null;
  /** The lesson after this one, once this one is finished and so the next is open. Null until then, and for the last. */
  nextLessonId: string | null;
  title: string;
  aim: string;
  /** The Professor at something to do with this lesson, to open it with. Null where no scene fits: it opens with one of his usual poses. */
  scene: SceneView | null;
  status: LessonStatus;
  estMinutes: number;
  /** The part the reader was last on, counted from 0, or null when they have not been in it before. */
  place: number | null;
  /** How it is laid out: in steps, a part to a sheet, or as a chapter read straight through with its questions at the end. */
  format: LessonFormat;
  completed: boolean;
  /** The course's word on what it leaves for a desk, given with its first lesson only, where it is read before anything else. */
  scope: string | null;
  /**
   * How the course is written, given with its first lesson while nothing in the course is finished: the one moment
   * it can still be started again another way. Null from then on.
   */
  written: { difficulty: Difficulty; depth: Depth; topic: string; quiz: boolean } | null;
  /** Said to the learner when this lesson was pitched up or down from the last answers. */
  pacingReason: string | null;
  /** Why the lesson was not written, when it was not and the reader runs the site. Null to anybody else. */
  failure: string | null;
  /** What this learner has already said about this lesson, if anything. */
  feedback: LessonFeedback | null;
  /** True when its reader has put it on their list to come back to. */
  listed: boolean;
  /** True when it has been written a second time, another way, which is done once. */
  retold: boolean;
  segments: SegmentView[];
}

export interface AnswerResult {
  correct: boolean;
  /** Which option was right, for a multiple-choice question. */
  correctIndex: number | null;
  /** What was chosen or written. */
  selectedIndex: number | null;
  answerText: string | null;
  /** The reference answer, for a written question. */
  expectedAnswer: string | null;
  explanation: string | null;
  /** The marker's words, for a written question. */
  feedback: string | null;
  xp: number;
  /** What to ask for a second look with. There only for a written answer marked wrong that has not had one. */
  appealId: string | null;
  /** How a second look came out: the mark was kept, or changed to right. Null when none was asked for. */
  appeal: Appeal | null;
}

export type Appeal = 'kept' | 'changed';

export interface LessonCompletion {
  score: number;
  correct: number;
  total: number;
  xp: number;
  streak: number;
  /** True the first time today that anything was finished. */
  streakGrew: boolean;
  badges: Badge[];
  nextLessonId: string | null;
  courseFinished: boolean;
  /** True when it was finished without being marked: the questions were skipped, or there were none. The score then says nothing. */
  unscored: boolean;
}

/** What may be sent with finishing a lesson: `skip` to finish it with questions left unanswered, by choice. */
export const completeRequestSchema = z.object({ skip: z.boolean().optional() });

export interface ReviewItem {
  cardId: string;
  courseTitle: string;
  lessonTitle: string;
  question: Omit<QuestionView, 'answered'>;
}

export interface ReviewQueue {
  /** The questions offered now: a handful at most, however many are due. */
  due: ReviewItem[];
  /** How many more are due but kept back for later, so that a review stays a short sitting. */
  held: number;
  /** When the next question is offered, if none is now: when one comes due, or when some of those kept back are let through. */
  nextDueAt: string | null;
  total: number;
}

export interface ReviewResult extends AnswerResult {
  /** When this question comes back. */
  dueAt: string;
  /** Whole days until then; 0 is later today. */
  intervalDays: number;
}

export interface Me {
  id: string;
  name: string;
  /**
   * True for somebody's first few days. The pages then leave out what is still nothing: a streak of none, a chart
   * with no bricks, badges not begun. After that a nought is said as a nought.
   */
  settling: boolean;
  /** Empty for a guest, who has given none. */
  email: string;
  /** True for somebody learning with no account yet: what they do is kept, in this browser only, until they make it an account. */
  guest: boolean;
  /** For a guest who bought Pro: the address they gave at the checkout, where the link that makes it an account was sent. Null otherwise. */
  claimEmail: string | null;
  /**
   * Set when this account logged in from a browser that had been learning, or had bought, as a guest: what there is
   * to bring over, for its owner to say yes or no to. Learning and purchases are asked apart. Null when nothing waits.
   */
  guestOffer: { learning: { courses: number; lessons: number; xp: number } | null; pro: boolean; second: boolean; orders: number } | null;
  tier: Tier;
  xp: number;
  level: LevelProgress;
  streak: number;
  /** Whether anything was finished today, so the streak is safe until tomorrow. */
  doneToday: boolean;
  bestStreak: number;
  reviewsDue: number;
  coursesUnderWay: number;
  courseLimit: number | null;
  /** Whether a paid plan can be bought here yet. */
  billingOpen: boolean;
  /** Questions this account may put to the tutor in a day: null for as many as it likes (Pro), nought for none. */
  tutorPerDay: number | null;
  /** Words or phrases of a lesson this account may look up in a day: null for as many as it likes (Pro), nought for none. */
  definesPerDay: number | null;
  /** For somebody on Pro: when the plan next renews, or, once they have cancelled, when it ends. One or the other, or neither. */
  plan: { renewsAt: string | null; endsAt: string | null };
  /** Whether the account has a password. One made by a link alone has none, and is asked to confirm things another way. */
  hasPassword: boolean;
  /** True for whoever runs the site. */
  admin: boolean;
  /** How this reader likes lessons written. */
  depth: Depth;
  /** How much of a new topic they usually know already: what a new course starts out pitched at, with nothing asked. */
  knows: Difficulty;
  /** The time zone this reader's days are counted in, or null while it is not known and they are counted in UTC. */
  timeZone: string | null;
  /** Where their own picture is to be had, or null while they have none and are shown as their initial. */
  avatar: string | null;
}

export interface Progress {
  me: Me;
  badges: Badge[];
  lessonsCompleted: number;
  coursesCompleted: number;
  /** Share of scored answers that were right, 0 to 100, or null with none yet. */
  accuracyPct: number | null;
  /** The last 14 days, oldest first: how many lessons were finished on each. */
  days: { day: string; lessons: number }[];
  /** The day the first lesson was finished, or null with none yet. The chart starts there while that is recent. */
  firstDay: string | null;
}

/** What a refusal says. `code` is for the page to act on; `message` is for the learner. */
export interface Refusal {
  code: string;
  message: string;
}
