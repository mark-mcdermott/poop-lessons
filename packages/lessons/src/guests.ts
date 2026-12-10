import { z } from 'zod';

// Guests: people learning with no account yet. What they may do is set here
// as numbers that whoever runs the site can change without a deployment. The
// numbers and the arithmetic are here; keeping them, and counting against
// them, are the site's.

/**
 * What a guest may do, and what all guests together may cost in a day.
 *
 * Three things are held apart on purpose. How many courses a guest may have
 * under way is about the product. How much a guest, or an address, may have
 * written in a day is about one person not taking too much. What every guest
 * together may have written, and what that may cost, is about the bill.
 */
export const guestLimitsSchema = z.object({
  /** Whether anybody may learn without an account at all. Off until it is switched on. */
  open: z.boolean(),
  /** Whether somebody with no account may buy Pro. A switch of its own, off until it is switched on: turning it off stops new purchases and touches nobody who has bought. */
  proOpen: z.boolean(),
  /** Courses a guest may have under way at once. */
  activeCourses: z.number().int().min(0).max(20),
  /** Courses one guest may start in a day, however many they finish or remove. */
  coursesPerDay: z.number().int().min(0).max(100),
  /** Lessons written for one guest in a day. */
  lessonsPerDay: z.number().int().min(0).max(500),
  /** Guests that may begin from one network address in a day. */
  identitiesPerIpPerDay: z.number().int().min(0).max(1000),
  /** Courses that may be started by guests from one network address in a day. */
  coursesPerIpPerDay: z.number().int().min(0).max(1000),
  /** Courses started by all guests together in a day. */
  siteCoursesPerDay: z.number().int().min(0).max(100000),
  /** Lessons written for all guests together in a day. */
  siteLessonsPerDay: z.number().int().min(0).max(1000000),
  /** What all guests together may cost in a day, in cents, by the estimates below. */
  siteDailyBudgetCents: z.number().int().min(0).max(10000000),
  /** What planning a course is reckoned to cost, in cents. An estimate: the model's bill is the truth. */
  courseCostCents: z.number().min(0).max(1000),
  /** What writing a lesson is reckoned to cost, in cents. An estimate too. */
  lessonCostCents: z.number().min(0).max(1000),
  /** Days a guest who has bought nothing may stay away before what they did is cleared out. */
  idleDays: z.number().int().min(1).max(3650),
  /**
   * Questions a free account may put to the tutor in a day, as a taste of what Pro has without limit. It is kept
   * with the guests' numbers because it is the same kind of thing: a number about the model's bill that whoever
   * runs the site should be able to change without a deployment. None switches the taste off.
   */
  freeTutorPerDay: z.number().int().min(0).max(100),
  /** The same for a guest, who has given no address and so is given less. */
  guestTutorPerDay: z.number().int().min(0).max(100),
  /** Words or phrases of a lesson a free account may look up in a day. Each is a small question to a model. */
  freeDefinesPerDay: z.number().int().min(0).max(500),
  /** The same for a guest. */
  guestDefinesPerDay: z.number().int().min(0).max(500),
});

export type GuestLimits = z.infer<typeof guestLimitsSchema>;

/** What holds until somebody sets otherwise: closed, and modest when opened. */
export const DEFAULT_GUEST_LIMITS: GuestLimits = {
  open: false,
  proOpen: false,
  activeCourses: 1,
  coursesPerDay: 2,
  lessonsPerDay: 12,
  identitiesPerIpPerDay: 3,
  coursesPerIpPerDay: 4,
  siteCoursesPerDay: 60,
  siteLessonsPerDay: 300,
  siteDailyBudgetCents: 300,
  courseCostCents: 1,
  lessonCostCents: 1,
  idleDays: 30,
  freeTutorPerDay: 3,
  guestTutorPerDay: 1,
  freeDefinesPerDay: 20,
  guestDefinesPerDay: 5,
};

/** What was kept, made whole: anything missing or not a sensible number is the default, so a bad edit cannot open the doors. */
export function readGuestLimits(kept: unknown): GuestLimits {
  if (typeof kept !== 'object' || kept === null) return DEFAULT_GUEST_LIMITS;
  const whole: Record<string, unknown> = { ...DEFAULT_GUEST_LIMITS };
  const shape = guestLimitsSchema.shape as Record<string, z.ZodType>;
  for (const [name, value] of Object.entries(kept)) {
    if (name in shape && shape[name]!.safeParse(value).success) whole[name] = value;
  }
  return whole as GuestLimits;
}

/** What all guests together have had in a day. */
export interface GuestDay {
  identities: number;
  courses: number;
  lessons: number;
  /** In hundredths of a cent, so that a lesson reckoned at a fraction of a cent still adds up. */
  spentCentiCents: number;
}

export type GuestSpend = 'course' | 'lesson';

/** What one more of this is reckoned to cost, in hundredths of a cent. */
export function costOf(kind: GuestSpend, limits: GuestLimits): number {
  return Math.round((kind === 'course' ? limits.courseCostCents : limits.lessonCostCents) * 100);
}

/**
 * Whether all guests together may have one more of this today, and if not,
 * which limit says so. The database asks the same thing in one statement as
 * it counts; this is the same rule, for saying why.
 */
export function roomFor(kind: GuestSpend, day: GuestDay, limits: GuestLimits): 'ok' | 'count' | 'budget' {
  const had = kind === 'course' ? day.courses : day.lessons;
  const most = kind === 'course' ? limits.siteCoursesPerDay : limits.siteLessonsPerDay;
  if (had >= most) return 'count';
  if (day.spentCentiCents + costOf(kind, limits) > limits.siteDailyBudgetCents * 100) return 'budget';
  return 'ok';
}
