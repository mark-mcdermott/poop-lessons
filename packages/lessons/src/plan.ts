// The two plans and what each allows. From Fullstack Wolfpack's
// `core/access.ts` and `core/billing.ts`.

export const TIERS = ['free', 'pro'] as const;
export type Tier = (typeof TIERS)[number];

/** How many courses a free account may have under way at once. Finished ones do not count. */
export const FREE_COURSE_LIMIT = 3;

/** What Pro adds. Review is not here: it is how the learning sticks, so everybody has it. */
export const PRO_FEATURES = ['unlimited_courses', 'tutor', 'stronger_writer'] as const;
export type ProFeature = (typeof PRO_FEATURES)[number];

export function can(tier: Tier, _feature: ProFeature): boolean {
  return tier === 'pro';
}

/** Whether an account with `underWay` unfinished courses may start another. */
export function mayStartCourse(tier: Tier, underWay: number, limit: number | null = tier === 'pro' ? null : FREE_COURSE_LIMIT): boolean {
  return limit === null || underWay < limit;
}

/**
 * How many courses somebody may have under way at once, or null for as many
 * as they like. Pro has no limit, whoever has it. A guest has the guests'
 * limit, which whoever runs the site sets, and an account the free one.
 */
export function courseLimitFor(tier: Tier, guest: boolean, guests: { activeCourses: number }): number | null {
  if (tier === 'pro') return null;
  return guest ? guests.activeCourses : FREE_COURSE_LIMIT;
}

/**
 * How many questions somebody may put to the tutor in a day, or null for as
 * many as they like. The tutor is Pro's. Everybody else is given a few a day
 * to try it with, a guest fewer than an account, and none at all when whoever
 * runs the site has set none.
 */
export function tutorPerDayFor(tier: Tier, guest: boolean, limits: { freeTutorPerDay: number; guestTutorPerDay: number }): number | null {
  if (tier === 'pro') return null;
  return guest ? limits.guestTutorPerDay : limits.freeTutorPerDay;
}

/**
 * Stripe's statuses that keep Pro. `past_due` keeps it while Stripe retries
 * the card; Pro is lost only once the subscription has truly lapsed.
 */
const PRO_STATUSES = new Set(['active', 'trialing', 'past_due']);

export function tierForStripeStatus(status: string | null | undefined): Tier {
  return status && PRO_STATUSES.has(status) ? 'pro' : 'free';
}
