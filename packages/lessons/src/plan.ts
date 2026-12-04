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
export function mayStartCourse(tier: Tier, underWay: number): boolean {
  return tier === 'pro' || underWay < FREE_COURSE_LIMIT;
}

/**
 * Stripe's statuses that keep Pro. `past_due` keeps it while Stripe retries
 * the card; Pro is lost only once the subscription has truly lapsed.
 */
const PRO_STATUSES = new Set(['active', 'trialing', 'past_due']);

export function tierForStripeStatus(status: string | null | undefined): Tier {
  return status && PRO_STATUSES.has(status) ? 'pro' : 'free';
}
