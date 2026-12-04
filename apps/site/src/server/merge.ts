import { eq, sql } from 'drizzle-orm';
import type Stripe from 'stripe';
import { cancelAndRefund, getStripe, guestPurchaseBy } from './billing';
import { getDb } from './db';
import { subscription, user } from './db/schema';
import { noteGuest } from './guests';
import type { SignedInUser } from './session';
import { Refused } from './site';

// Joining a guest to an account that already exists: everything the guest
// did becomes the account's, and the guest is gone.
//
// It is only ever done for somebody who has shown they are both. Holding the
// guest's browser shows the first. The second is shown by logging in to the
// account, or, for a purchase, by the account's own proved address being the
// one the purchase was made with and its owner asking for it. An address
// somebody typed is never enough.

/** A subscription that Stripe still has going, in any state: one that could yet charge. */
const live = (row: { stripeSubscriptionId: string | null; status: string | null } | undefined): boolean =>
  Boolean(row?.stripeSubscriptionId) && !['canceled', 'incomplete_expired'].includes(row?.status ?? 'canceled');

/**
 * Makes everything a guest did the account's: courses, answers, reviews, XP,
 * streaks, shop orders and Pro. It says `merged`, or `nothing` when there was
 * no such guest to join (it was done already, or the first is not a guest, or
 * the second is not an account with a proved address).
 *
 * Nobody ends up with two plans. A guest's Pro moves to an account that has
 * none. Where both have one, the account's stands and the guest's is
 * cancelled and refunded; if Stripe cannot be reached for that, the guest's
 * plan is left on the guest, where it is still known about, and the rest is
 * joined all the same.
 *
 * The moving is one statement, so it happens whole or not at all. The guest
 * is deleted after, and only once nothing is left on them.
 */
export async function mergeGuest(guestId: number, accountId: number, client: Stripe | null = getStripe()): Promise<'merged' | 'nothing'> {
  if (guestId === accountId) return 'nothing';
  const db = await getDb();
  const people = await db.select({ id: user.id, uuid: user.uuid, guest: user.isAnonymous, proved: user.emailVerified }).from(user).where(sql`${user.id} IN (${guestId}, ${accountId})`);
  const from = people.find((one) => one.id === guestId);
  const to = people.find((one) => one.id === accountId);
  if (!from?.guest || !to || to.guest || !to.proved) return 'nothing';

  const plans = await db.select().from(subscription).where(sql`${subscription.userId} IN (${guestId}, ${accountId})`);
  const theirs = plans.find((row) => row.userId === guestId);
  const ours = plans.find((row) => row.userId === accountId);
  // What becomes of the guest's plan: it moves, or is dropped (cancelled first if it was a second one), or is left.
  let plan: 'move' | 'drop' | 'leave' = 'drop';
  if (live(theirs) && !live(ours)) plan = 'move';
  else if (live(theirs) && theirs?.stripeSubscriptionId) {
    const ended = client ? await client.subscriptions.retrieve(theirs.stripeSubscriptionId).then((sub) => cancelAndRefund(client, sub), () => false) : false;
    if (!ended) console.error(`A guest with Pro was joined to an account with Pro, and the guest's plan (${theirs.stripeSubscriptionId}) could not be cancelled. It is left on the guest and needs cancelling by hand in Stripe.`);
    plan = ended ? 'drop' : 'leave';
  }

  const g = guestId;
  const a = accountId;
  const moved = (table: string) => sql`UPDATE ${sql.raw(table)} SET user_id = ${a} WHERE user_id = ${g}`;
  // A guest's courses are their own, so nothing of theirs can clash with what the account has: each row just changes hands.
  // The running totals are the one thing both may have, and are added together.
  await db.execute(sql`
    WITH
      c AS (${moved('courses')}),
      at AS (${moved('attempts')}),
      lp AS (${moved('lesson_progress')}),
      pl AS (${moved('lesson_place')}),
      lf AS (${moved('lesson_feedback')}),
      rc AS (${moved('review_cards')}),
      xp AS (${moved('xp_events')}),
      o AS (${moved('orders')}),
      totals AS (
        INSERT INTO learners (user_id, xp, streak, best_streak, last_active_day, time_zone, reviews_done, depth)
        SELECT ${a}, xp, streak, best_streak, last_active_day, time_zone, reviews_done, depth FROM learners WHERE user_id = ${g}
        ON CONFLICT (user_id) DO UPDATE SET
          xp = learners.xp + excluded.xp,
          reviews_done = learners.reviews_done + excluded.reviews_done,
          best_streak = greatest(learners.best_streak, excluded.best_streak),
          streak = CASE WHEN coalesce(excluded.last_active_day, '') > coalesce(learners.last_active_day, '') THEN excluded.streak ELSE learners.streak END,
          last_active_day = nullif(greatest(coalesce(learners.last_active_day, ''), coalesce(excluded.last_active_day, '')), ''),
          time_zone = coalesce(learners.time_zone, excluded.time_zone),
          depth = coalesce(learners.depth, excluded.depth),
          updated_at = now()
      ),
      spent AS (DELETE FROM learners WHERE user_id = ${g}),
      was AS (DELETE FROM subscriptions WHERE user_id = ${g} AND ${plan !== 'leave'} RETURNING stripe_customer_id, stripe_subscription_id, status, current_period_end),
      plan AS (
        INSERT INTO subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end)
        SELECT ${a}, stripe_customer_id, stripe_subscription_id, status, current_period_end FROM was WHERE ${plan === 'move'}
        ON CONFLICT (user_id) DO UPDATE SET
          stripe_customer_id = excluded.stripe_customer_id,
          stripe_subscription_id = excluded.stripe_subscription_id,
          status = excluded.status,
          current_period_end = excluded.current_period_end,
          purchase_email = NULL,
          updated_at = now()
      )
    SELECT 1
  `);

  // Gone only if nothing is left on them. A plan that was left keeps them, and they are never cleared out.
  await db.execute(sql`
    DELETE FROM users WHERE id = ${g} AND is_anonymous
      AND NOT EXISTS (SELECT 1 FROM courses WHERE user_id = ${g})
      AND NOT EXISTS (SELECT 1 FROM orders WHERE user_id = ${g})
      AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE user_id = ${g})
  `);

  await noteGuest(from.uuid, 'registered');
  if (plan === 'move' && theirs?.stripeSubscriptionId && client) {
    // So Stripe's own record names the account too. The plan is found by its customer either way.
    await client.subscriptions.update(theirs.stripeSubscriptionId, { metadata: { user: to.uuid } }).catch(() => undefined);
  }
  return 'merged';
}

/** Whether a Pro bought with no account, at this account's own proved address, is waiting to be added to it. */
export async function purchaseWaitingFor(accountId: number): Promise<{ uuid: string } | null> {
  const db = await getDb();
  const [row] = await db.select({ email: user.email, proved: user.emailVerified, guest: user.isAnonymous }).from(user).where(eq(user.id, accountId)).limit(1);
  if (!row?.proved || row.guest) return null;
  return guestPurchaseBy(row.email);
}

/**
 * Adds a Pro bought with no account to the account whose address it was
 * bought with, along with whatever was learned beside it. It is for a buyer
 * who has an account and bought in a browser that was not logged in to it.
 * It happens only when the account's owner asks, logged in, and only for an
 * address they have proved is theirs.
 */
export async function adoptPurchase(account: SignedInUser, client: Stripe | null = getStripe()): Promise<void> {
  const waiting = account.guest ? null : await purchaseWaitingFor(account.id);
  if (!waiting) throw new Refused('nothing_waiting', 'There is no purchase waiting for this account.', 404);
  const db = await getDb();
  const [guest] = await db.select({ id: user.id }).from(user).where(eq(user.uuid, waiting.uuid)).limit(1);
  if (!guest || (await mergeGuest(guest.id, account.id, client)) !== 'merged') throw new Refused('nothing_waiting', 'There is no purchase waiting for this account.', 404);
}
