import type { Appeal, Depth, Difficulty, LessonStatus, QuestionKind, ReviewCard, ReviewRating, SegmentKind, Subject } from '@pooplessons/lessons';
import type { Address } from '@pooplessons/shop';
import { bigint, boolean, doublePrecision, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

// Every table has two keys. `id` is a plain integer for joins and never
// leaves the server. `uuid` is the only name a row has outside it: in a URL,
// an API response or an email.
const rowId = () => integer('id').primaryKey().generatedByDefaultAsIdentity();
const publicId = () => uuid('uuid').notNull().unique().defaultRandom();
const moment = (name: string) => timestamp(name, { withTimezone: true });

// The five tables Better Auth reads and writes. The columns are its contract:
// one missing here fails at sign-in, not at compile time.

export const user = pgTable('users', {
  id: rowId(),
  uuid: publicId(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  /** True for a guest: somebody learning with no account yet, whose address here is a made-up one that reaches nobody. */
  isAnonymous: boolean('is_anonymous').notNull().default(false),
  image: text('image'),
  createdAt: moment('created_at').notNull().defaultNow(),
  updatedAt: moment('updated_at').notNull().defaultNow(),
});

const owner = () =>
  integer('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

export const session = pgTable(
  'sessions',
  {
    id: rowId(),
    uuid: publicId(),
    userId: owner(),
    token: text('token').notNull().unique(),
    expiresAt: moment('expires_at').notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    createdAt: moment('created_at').notNull().defaultNow(),
    updatedAt: moment('updated_at').notNull().defaultNow(),
  },
  (table) => [index('sessions_user_id_idx').on(table.userId)],
);

/** How a user signs in. For email and password, `password` holds the hash. */
export const account = pgTable(
  'accounts',
  {
    id: rowId(),
    uuid: publicId(),
    userId: owner(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: moment('access_token_expires_at'),
    refreshTokenExpiresAt: moment('refresh_token_expires_at'),
    scope: text('scope'),
    password: text('password'),
    createdAt: moment('created_at').notNull().defaultNow(),
    updatedAt: moment('updated_at').notNull().defaultNow(),
  },
  (table) => [index('accounts_user_id_idx').on(table.userId)],
);

/** Email verification and password reset tokens. Both are short-lived. */
export const verification = pgTable(
  'verifications',
  {
    id: rowId(),
    uuid: publicId(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: moment('expires_at').notNull(),
    createdAt: moment('created_at').notNull().defaultNow(),
    updatedAt: moment('updated_at').notNull().defaultNow(),
  },
  (table) => [index('verifications_identifier_idx').on(table.identifier)],
);

/**
 * How often one address has lately asked for one route: `key` is the address
 * and the route, `lastRequest` a time in milliseconds. It is counted here so
 * that every server counts together. Better Auth writes its own rows and
 * clears the old ones away; the site's counted routes share the table.
 */
export const rateLimit = pgTable('rate_limits', {
  id: rowId(),
  uuid: publicId(),
  key: text('key').notNull().unique(),
  count: integer('count').notNull(),
  lastRequest: bigint('last_request', { mode: 'number' }).notNull(),
});

// ---- What is learned -----------------------------------------------------------


/** One learner's course on one topic. Nobody else ever reads it. */
export const course = pgTable(
  'courses',
  {
    id: rowId(),
    uuid: publicId(),
    userId: owner(),
    /** The topic as it was typed. */
    topic: text('topic').notNull(),
    /** The topic as the outline titled it. */
    title: text('title').notNull(),
    blurb: text('blurb').notNull().default(''),
    difficulty: text('difficulty').$type<Difficulty>().notNull().default('beginner'),
    /** What it comes under, as whoever planned it said. Null for a course planned before that was asked. */
    subject: text('subject').$type<Subject>(),
    /** What the course leaves for time at a desk, said to its reader. Null when the topic fits short sittings, as most do. */
    scope: text('scope'),
    /** How this course's lessons are written, chosen when it was started. Null follows the account's own choice. */
    depth: text('depth').$type<Depth>(),
    /** Whether its lessons end in questions. False for a reader who asked for the reading alone. */
    quiz: boolean('quiz').notNull().default(true),
    /**
     * True for a detour: one short lesson on a term met in the middle of another lesson, taken there and then and
     * come back from. It is kept as a course of one lesson so that everything a lesson has (its text, its questions,
     * its review cards) works for it unchanged, but it is not one of the reader's courses: it is not listed with
     * them, not counted against how many they may have, and finishing it finishes no course.
     */
    detour: boolean('detour').notNull().default(false),
    /** True for a course that was started again another way. The first such change costs its reader nothing; a second is a new course like any other. */
    restarted: boolean('restarted').notNull().default(false),
    /** Which model wrote the outline. */
    model: text('model'),
    /** What a model said to study after this course, the best first, asked for once when the course is finished. Null until then. */
    followUps: jsonb('follow_ups').$type<string[]>(),
    createdAt: moment('created_at').notNull().defaultNow(),
    updatedAt: moment('updated_at').notNull().defaultNow(),
  },
  (table) => [index('courses_user_id_idx').on(table.userId)],
);

/**
 * One sitting. A row is made for every lesson of the outline when the course
 * is, with a title and an aim and nothing else: its segments are written when
 * the learner is about to reach it.
 */
export const lesson = pgTable(
  'lessons',
  {
    id: rowId(),
    uuid: publicId(),
    courseId: integer('course_id')
      .notNull()
      .references(() => course.id, { onDelete: 'cascade' }),
    /** Its place in the course, from 0. */
    position: integer('position').notNull(),
    title: text('title').notNull(),
    aim: text('aim').notNull().default(''),
    status: text('status').$type<LessonStatus>().notNull().default('pending'),
    /** When writing began, so a writer that died can be told from one still at work. */
    writingStartedAt: moment('writing_started_at'),
    /** How long its writing took, in milliseconds, from being taken to being ready. What a reader waiting for another is told to expect comes from these. */
    wroteMs: integer('wrote_ms'),
    /** One sentence on what it taught, which the lessons after it are told. */
    takeaway: text('takeaway').notNull().default(''),
    /** Why the last writing of it failed, in the model's or the parser's own words. Null once it is written. For whoever runs the site. */
    failure: text('failure'),
    /** How it was written, for telling afterwards which kind of lesson people liked. */
    depth: text('depth').$type<Depth>(),
    estMinutes: integer('est_minutes').notNull().default(3),
    /** What it was pitched at, which is the course's difficulty moved by how the last answers went. */
    difficulty: text('difficulty').$type<Difficulty>(),
    /** Why it was pitched there, in words for the learner. Null when the pace held. */
    pacingReason: text('pacing_reason'),
    model: text('model'),
    /** True once its reader has had it written a second time, another way. It is done once: a third telling would be a way to have lessons written without end. */
    retold: boolean('retold').notNull().default(false),
    createdAt: moment('created_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('lessons_course_position_uq').on(table.courseId, table.position)],
);

export const segment = pgTable(
  'segments',
  {
    id: rowId(),
    uuid: publicId(),
    lessonId: integer('lesson_id')
      .notNull()
      .references(() => lesson.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    kind: text('kind').$type<SegmentKind>().notNull(),
    title: text('title').notNull(),
    /** Markdown. */
    body: text('body').notNull().default(''),
  },
  (table) => [index('segments_lesson_id_idx').on(table.lessonId)],
);

export const question = pgTable(
  'questions',
  {
    id: rowId(),
    uuid: publicId(),
    segmentId: integer('segment_id')
      .notNull()
      .references(() => segment.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    kind: text('kind').$type<QuestionKind>().notNull(),
    prompt: text('prompt').notNull(),
    /** The choices of a multiple-choice question. */
    options: jsonb('options').$type<string[]>(),
    correctIndex: integer('correct_index'),
    /** What a written answer is marked against. */
    expectedAnswer: text('expected_answer'),
    explanation: text('explanation'),
    /** False for a guess asked before the answer was taught. Copied from the segment's kind when written. */
    scored: boolean('scored').notNull().default(true),
  },
  (table) => [index('questions_segment_id_idx').on(table.segmentId)],
);

// ---- What a learner has done ------------------------------------------------------

/** One answer to one question in a lesson. Only the first to a question is kept: a second try changes nothing. */
export const attempt = pgTable(
  'attempts',
  {
    id: rowId(),
    uuid: publicId(),
    userId: owner(),
    questionId: integer('question_id')
      .notNull()
      .references(() => question.id, { onDelete: 'cascade' }),
    selectedIndex: integer('selected_index'),
    answerText: text('answer_text'),
    correct: boolean('correct').notNull(),
    /** A written answer's mark, 0 to 5. */
    score: integer('score'),
    /** The marker's words on a written answer. */
    feedback: text('feedback'),
    /** How a second look at a wrong mark came out. Null when none was asked for: there is one to an answer. */
    appeal: text('appeal').$type<Appeal>(),
    createdAt: moment('created_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('attempts_user_question_uq').on(table.userId, table.questionId)],
);

/** A lesson a learner finished, and what they scored. */
export const lessonProgress = pgTable(
  'lesson_progress',
  {
    id: rowId(),
    uuid: publicId(),
    userId: owner(),
    lessonId: integer('lesson_id')
      .notNull()
      .references(() => lesson.id, { onDelete: 'cascade' }),
    /** 0 to 100. */
    score: integer('score').notNull(),
    /**
     * True when the lesson was finished without being marked: its questions were skipped, or it had none. Its
     * score then says nothing about how it went, and is left out of whatever counts scores.
     */
    unscored: boolean('unscored').notNull().default(false),
    completedAt: moment('completed_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('lesson_progress_user_lesson_uq').on(table.userId, table.lessonId)],
);

/**
 * A learner's own picture, kept here in the database and nowhere else. It is
 * small: the page that sends it has already cut it square and shrunk it. It
 * has a table to itself so that nothing which reads an account ever carries
 * a picture along with it. The picture is held as base64 text, which every
 * way this site reaches its database carries without argument.
 */
export const avatar = pgTable('avatars', {
  id: rowId(),
  userId: owner().unique(),
  /** What kind of picture it is: image/webp, image/jpeg or image/png. */
  mime: text('mime').notNull(),
  /** The picture itself, in base64. */
  data: text('data').notNull(),
  updatedAt: moment('updated_at').notNull().defaultNow(),
});

/**
 * Where a learner has got to in a lesson they have not finished: which part
 * they were last on. Kept with the account, so a lesson begun on one machine
 * opens at the same place on another.
 */
export const lessonPlace = pgTable(
  'lesson_place',
  {
    id: rowId(),
    userId: owner(),
    lessonId: integer('lesson_id')
      .notNull()
      .references(() => lesson.id, { onDelete: 'cascade' }),
    /** The part, counted from 0. */
    at: integer('at').notNull(),
    updatedAt: moment('updated_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('lesson_place_user_lesson_uq').on(table.userId, table.lessonId)],
);

/**
 * What a learner has put by for another day. A row is one of two things: a
 * topic to make a course of some time (a term met in a lesson, or an idea
 * that came while busy with another), or a lesson already read that they
 * want to go through again. One has a topic and the other a lesson, never
 * both.
 */
export const listItem = pgTable(
  'list_items',
  {
    id: rowId(),
    uuid: publicId(),
    userId: owner(),
    /** The topic, as it would be typed into the box. Null for a lesson to come back to. */
    topic: text('topic'),
    /** A line on what the topic is, when it was kept from a lesson that said. */
    note: text('note'),
    /** The lesson to come back to. Null for a topic. */
    lessonId: integer('lesson_id').references(() => lesson.id, { onDelete: 'cascade' }),
    createdAt: moment('created_at').notNull().defaultNow(),
  },
  (table) => [index('list_items_user_id_idx').on(table.userId), uniqueIndex('list_items_user_lesson_uq').on(table.userId, table.lessonId)],
);

/** What a learner thought of a lesson: a thumb up or down, a word on it, and from whoever runs the site a mark out of ten. One each. */
export const lessonFeedback = pgTable(
  'lesson_feedback',
  {
    id: rowId(),
    uuid: publicId(),
    userId: owner(),
    lessonId: integer('lesson_id')
      .notNull()
      .references(() => lesson.id, { onDelete: 'cascade' }),
    helpful: boolean('helpful'),
    /** 1 to 10. */
    rating: integer('rating'),
    comment: text('comment'),
    createdAt: moment('created_at').notNull().defaultNow(),
    updatedAt: moment('updated_at').notNull().defaultNow(),
  },
  (table) => [uniqueIndex('lesson_feedback_user_lesson_uq').on(table.userId, table.lessonId)],
);

/** A learner's running totals. One row each, made the first time they earn anything. */
export const learner = pgTable('learners', {
  id: rowId(),
  uuid: publicId(),
  userId: owner().unique(),
  xp: integer('xp').notNull().default(0),
  streak: integer('streak').notNull().default(0),
  bestStreak: integer('best_streak').notNull().default(0),
  /** The last day anything was finished, as YYYY-MM-DD where the learner is (in UTC while their time zone is not known). */
  lastActiveDay: text('last_active_day'),
  /** The learner's time zone, as their browser names it, such as America/Chicago. Null until a browser has said. */
  timeZone: text('time_zone'),
  reviewsDone: integer('reviews_done').notNull().default(0),
  /** How this learner likes lessons written. Null until they say: then it is the quick and plain kind. */
  depth: text('depth').$type<Depth>(),
  /** How much of a new topic they usually know already, if they have said. Null starts a course from the beginning. */
  level: text('level').$type<Difficulty>(),
  updatedAt: moment('updated_at').notNull().defaultNow(),
});

/**
 * Things about the site that whoever runs it can change without a deployment,
 * each under a name. What a guest may do is one.
 */
export const setting = pgTable('settings', {
  key: text('key').primaryKey(),
  value: jsonb('value').notNull(),
  updatedAt: moment('updated_at').notNull().defaultNow(),
});

/**
 * What became of each guest: when they began, and when, if ever, they made it
 * an account or bought Pro. It is how many guests go on to do either that is
 * wanted from it, so a row outlives its guest: it names them by their public
 * id and is not tied to their row, which is cleared out if they never return.
 */
export const guestJourney = pgTable('guest_journeys', {
  userUuid: text('user_uuid').primaryKey(),
  startedAt: moment('started_at').notNull().defaultNow(),
  /** When the guest confirmed an address and became an account, or was joined to one they already had. */
  registeredAt: moment('registered_at'),
  /** When the guest's first Pro subscription began. */
  proAt: moment('pro_at'),
});

/**
 * A guest's browser logged in to an account. Nothing moved: this is the note
 * that the account's owner held that guest's browser, which is what lets them
 * choose to bring the guest's learning, or its purchases, to the account. It
 * goes when the guest does.
 */
export const guestOffer = pgTable('guest_offers', {
  id: rowId(),
  /** The account that logged in. One note each: a later guest takes the place of an earlier. */
  userId: owner().unique(),
  guestId: integer('guest_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  /** True once the owner has said yes or no to the learning, so they are not asked again. */
  learningSettled: boolean('learning_settled').notNull().default(false),
  createdAt: moment('created_at').notNull().defaultNow(),
});

/**
 * What all guests together have had in a day: how many began, how many
 * courses and lessons were written for them, and what that is reckoned to
 * have cost. One row a day, counted up in one statement so that servers
 * counting at once cannot go past a limit between them.
 */
export const guestUsage = pgTable('guest_usage', {
  /** The day, as 2026-12-04, by the clock in UTC. */
  day: text('day').primaryKey(),
  identities: integer('identities').notNull().default(0),
  courses: integer('courses').notNull().default(0),
  lessons: integer('lessons').notNull().default(0),
  /** In hundredths of a cent. */
  spentCentiCents: integer('spent_centi_cents').notNull().default(0),
});

/**
 * What a model said a learner might study next, kept so that it is asked only
 * when what they have studied changes. One row each.
 */
export const suggestion = pgTable('suggestions', {
  id: rowId(),
  uuid: publicId(),
  userId: owner().unique(),
  /** The topics, best fit first. Empty when the model had nothing usable to say. */
  topics: jsonb('topics').$type<string[]>().notNull(),
  /** What had been studied when these were asked for, in short. When it no longer matches, they are asked for again. */
  basis: text('basis').notNull(),
  /** Which model suggested them. Null when none answered. */
  model: text('model'),
  updatedAt: moment('updated_at').notNull().defaultNow(),
});

/** Where each bit of XP came from. The total is on the learner's row; this is the record of it. */
export const xpEvent = pgTable(
  'xp_events',
  {
    id: rowId(),
    uuid: publicId(),
    userId: owner(),
    kind: text('kind').$type<'answer' | 'lesson' | 'streak' | 'review'>().notNull(),
    xp: integer('xp').notNull(),
    createdAt: moment('created_at').notNull().defaultNow(),
  },
  (table) => [index('xp_events_user_id_idx').on(table.userId)],
);

/** What is remembered about one learner and one question, for bringing it back at the right time. */
export const reviewCard = pgTable(
  'review_cards',
  {
    id: rowId(),
    uuid: publicId(),
    userId: owner(),
    questionId: integer('question_id')
      .notNull()
      .references(() => question.id, { onDelete: 'cascade' }),
    interval: integer('interval').notNull().default(0),
    repetitions: integer('repetitions').notNull().default(0),
    efactor: doublePrecision('efactor').notNull().default(2.5),
    reps: integer('reps').notNull().default(0),
    lapses: integer('lapses').notNull().default(0),
    due: moment('due').notNull().defaultNow(),
    lastReviewedAt: moment('last_reviewed_at'),
  },
  (table) => [
    uniqueIndex('review_cards_user_question_uq').on(table.userId, table.questionId),
    index('review_cards_due_idx').on(table.userId, table.due),
  ],
);

/** Every review, kept for good. */
export const reviewLog = pgTable('review_logs', {
  id: rowId(),
  uuid: publicId(),
  cardId: integer('card_id')
    .notNull()
    .references(() => reviewCard.id, { onDelete: 'cascade' }),
  rating: text('rating').$type<ReviewRating>().notNull(),
  interval: integer('interval').notNull(),
  efactor: doublePrecision('efactor').notNull(),
  reviewedAt: moment('reviewed_at').notNull().defaultNow(),
  /** What was written, kept so that a second look marks the answer that was given and not a new one. */
  answerText: text('answer_text'),
  /** The card as it was before this review, so that a mark changed on a second look can be scheduled again from there. */
  before: jsonb('before').$type<ReviewCard>(),
  /** How a second look at a wrong mark came out. Null when none was asked for. */
  appeal: text('appeal').$type<Appeal>(),
});

/** An account's Stripe customer and subscription. The plan is read from `status` each time; it is stored nowhere else. */
export const subscription = pgTable('subscriptions', {
  id: rowId(),
  uuid: publicId(),
  userId: owner().unique(),
  stripeCustomerId: text('stripe_customer_id').unique(),
  stripeSubscriptionId: text('stripe_subscription_id'),
  /** Stripe's own word for it: active, past_due, canceled and the rest. */
  status: text('status'),
  /**
   * The address Stripe collected at the checkout, for a guest who bought with
   * no account. It is where the link that makes them an account is sent, and
   * how a purchase is found again by somebody who has lost the browser they
   * bought in. It proves nothing by itself: only opening a link sent to it does.
   */
  purchaseEmail: text('purchase_email'),
  currentPeriodEnd: moment('current_period_end'),
  /** Set when the plan has been cancelled and is running out its time: the moment it ends. Null while it is set to renew. */
  endsAt: moment('ends_at'),
  updatedAt: moment('updated_at').notNull().defaultNow(),
});

// ---- The shop ------------------------------------------------------------------

/** What was bought, as it was priced when the order was made. */
export interface OrderItem {
  /** Printful's sync variant id. */
  variantId: string;
  name: string;
  label: string;
  quantity: number;
  priceCents: number;
}

/**
 * pending: checkout started. paid: Stripe took the money. processing: sent to
 * be printed. Then shipped, or failed or canceled if the printer said so.
 */
export const ORDER_STATUSES = ['pending', 'paid', 'processing', 'shipped', 'failed', 'canceled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** A shop order. The buyer need not have an account. */
export const order = pgTable(
  'orders',
  {
    id: rowId(),
    uuid: publicId(),
    userId: integer('user_id').references(() => user.id, { onDelete: 'set null' }),
    email: text('email'),
    status: text('status').$type<OrderStatus>().notNull().default('pending'),
    items: jsonb('items').$type<OrderItem[]>().notNull(),
    subtotalCents: integer('subtotal_cents').notNull(),
    shippingCents: integer('shipping_cents').notNull(),
    totalCents: integer('total_cents').notNull(),
    shippingAddress: jsonb('shipping_address').$type<Address>().notNull(),
    /** Printful's name for the delivery method the buyer chose. */
    shippingMethod: text('shipping_method').notNull(),
    stripeSessionId: text('stripe_session_id').unique(),
    stripePaymentIntentId: text('stripe_payment_intent_id'),
    printfulOrderId: text('printful_order_id'),
    trackingNumber: text('tracking_number'),
    trackingUrl: text('tracking_url'),
    createdAt: moment('created_at').notNull().defaultNow(),
    updatedAt: moment('updated_at').notNull().defaultNow(),
  },
  (table) => [index('orders_user_id_idx').on(table.userId)],
);
