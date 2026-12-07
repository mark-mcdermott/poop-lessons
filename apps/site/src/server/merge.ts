import { and, eq, sql } from 'drizzle-orm';
import type Stripe from 'stripe';
import { cancelAndRefund, endPlanOf, getStripe, guestPurchaseBy, holdsPurchase } from './billing';
import { getDb } from './db';
import { course, guestOffer, learner, lessonProgress, order, subscription, user } from './db/schema';
import { noteGuest, tidyEmail } from './guests';
import type { SignedInUser } from './session';
import { Refused } from './site';

// A guest's browser logged in to an account that already exists. What the
// guest did, and what the guest bought, can become the account's, and never
// by itself.
//
// Logging in moves nothing. It leaves a note that the account's owner held
// the guest's browser, and the owner is then asked. Two things are asked
// apart, because they are not alike:
//
//   What was learned: courses, answers, reviews, XP. Brought over if the
//   owner says so.
//
//   What was bought: a Pro plan, orders from the shop. Holding the browser
//   it was bought in is what shows a purchase is somebody's, and it moves
//   only when the owner asks for that by name. An email address matching is
//   never enough: an address can be mistyped at a checkout, and whoever
//   reads that address did not pay.

/** A subscription that Stripe still has going, in any state: one that could yet charge. */
const live = (row: { stripeSubscriptionId: string | null; status: string | null } | undefined): boolean =>
  Boolean(row?.stripeSubscriptionId) && !['canceled', 'incomplete_expired'].includes(row?.status ?? 'canceled');

/** A guest and an account that may be joined: the first really a guest, the second an account with a proved address. */
async function pair(guestId: number, accountId: number): Promise<{ from: { uuid: string }; to: { uuid: string } } | null> {
  if (guestId === accountId) return null;
  const db = await getDb();
  const people = await db.select({ id: user.id, uuid: user.uuid, guest: user.isAnonymous, proved: user.emailVerified }).from(user).where(sql`${user.id} IN (${guestId}, ${accountId})`);
  const from = people.find((one) => one.id === guestId);
  const to = people.find((one) => one.id === accountId);
  return from?.guest && to && !to.guest && to.proved ? { from, to } : null;
}

/** Deletes a guest once nothing is left on them: nothing learned, nothing bought. One with anything bought is never deleted here. */
async function dropIfEmpty(guestId: number): Promise<void> {
  const db = await getDb();
  await db.execute(sql`
    DELETE FROM users WHERE id = ${guestId} AND is_anonymous
      AND NOT EXISTS (SELECT 1 FROM courses WHERE user_id = ${guestId})
      AND NOT EXISTS (SELECT 1 FROM orders WHERE user_id = ${guestId})
      AND NOT EXISTS (SELECT 1 FROM subscriptions WHERE user_id = ${guestId})
  `);
}

/**
 * A guest's browser has just logged in to an account. Nothing is moved. If
 * the guest did or bought anything, a note is left so the account's owner
 * can be asked; if not, the guest is simply gone.
 */
export async function noteGuestLoggedIn(guestId: number, accountId: number): Promise<void> {
  if (!(await pair(guestId, accountId))) return;
  const db = await getDb();
  const [learned] = await db.select({ id: course.id }).from(course).where(eq(course.userId, guestId)).limit(1);
  if (!learned && !(await holdsPurchase(guestId))) return dropIfEmpty(guestId);
  await db
    .insert(guestOffer)
    .values({ userId: accountId, guestId })
    .onConflictDoUpdate({ target: guestOffer.userId, set: { guestId, learningSettled: false, createdAt: new Date() } });
}

/** What is waiting to be decided by an account's owner, for the page that asks them. Null when nothing is. */
export interface Offer {
  /** What was learned as a guest, if the owner has not yet said yes or no to it. */
  learning: { courses: number; lessons: number; xp: number } | null;
  /** A Pro plan bought as a guest in the browser this account logged in from. */
  pro: boolean;
  /** True when the account has a plan of its own too: moving the guest's then cancels and refunds the guest's. */
  second: boolean;
  /** Orders from the shop made as that guest. */
  orders: number;
}

async function offerRow(accountId: number) {
  const db = await getDb();
  const [row] = await db.select().from(guestOffer).where(eq(guestOffer.userId, accountId)).limit(1);
  return row ?? null;
}

export async function offerFor(accountId: number): Promise<Offer | null> {
  const row = await offerRow(accountId);
  if (!row) return null;
  const db = await getDb();
  const [counted] = await db.select({ courses: sql<number>`count(*)::int` }).from(course).where(eq(course.userId, row.guestId));
  const [done] = await db.select({ lessons: sql<number>`count(*)::int` }).from(lessonProgress).where(eq(lessonProgress.userId, row.guestId));
  const [totals] = await db.select({ xp: learner.xp }).from(learner).where(eq(learner.userId, row.guestId)).limit(1);
  const plans = await db.select().from(subscription).where(sql`${subscription.userId} IN (${row.guestId}, ${accountId})`);
  const [bought] = await db.select({ orders: sql<number>`count(*)::int` }).from(order).where(eq(order.userId, row.guestId));
  const courses = counted?.courses ?? 0;
  const offer: Offer = {
    learning: !row.learningSettled && courses > 0 ? { courses, lessons: done?.lessons ?? 0, xp: totals?.xp ?? 0 } : null,
    pro: live(plans.find((plan) => plan.userId === row.guestId)),
    second: live(plans.find((plan) => plan.userId === accountId)),
    orders: bought?.orders ?? 0,
  };
  return offer.learning || offer.pro || offer.orders > 0 ? offer : null;
}

/**
 * Makes what a guest learned the account's: courses, answers, reviews, XP,
 * streaks and what they had put by for later. Nothing that was bought is touched. It is one statement, so
 * it happens whole or not at all.
 */
async function moveLearning(guestId: number, accountId: number): Promise<void> {
  const db = await getDb();
  const [g, a] = [guestId, accountId];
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
      li AS (${moved('list_items')}),
      totals AS (
        INSERT INTO learners (user_id, xp, streak, best_streak, last_active_day, time_zone, reviews_done, depth, level)
        SELECT ${a}, xp, streak, best_streak, last_active_day, time_zone, reviews_done, depth, level FROM learners WHERE user_id = ${g}
        ON CONFLICT (user_id) DO UPDATE SET
          xp = learners.xp + excluded.xp,
          reviews_done = learners.reviews_done + excluded.reviews_done,
          best_streak = greatest(learners.best_streak, excluded.best_streak),
          streak = CASE WHEN coalesce(excluded.last_active_day, '') > coalesce(learners.last_active_day, '') THEN excluded.streak ELSE learners.streak END,
          last_active_day = nullif(greatest(coalesce(learners.last_active_day, ''), coalesce(excluded.last_active_day, '')), ''),
          time_zone = coalesce(learners.time_zone, excluded.time_zone),
          depth = coalesce(learners.depth, excluded.depth),
          level = coalesce(learners.level, excluded.level),
          updated_at = now()
      ),
      spent AS (DELETE FROM learners WHERE user_id = ${g})
    SELECT 1
  `);
}

/**
 * Makes what a guest bought the account's: the Pro plan and any orders from
 * the shop.
 *
 * Nobody ends up with two plans. A guest's Pro moves to an account that has
 * none. Where both have one, the account's stands and the guest's is
 * cancelled and refunded first; if Stripe will not do that, nothing is moved
 * and this throws, to be tried again. Tried again after stopping anywhere,
 * it comes to the same thing.
 */
async function movePurchases(guestId: number, accountId: number, accountUuid: string, client: Stripe | null): Promise<void> {
  const db = await getDb();
  const plans = await db.select().from(subscription).where(sql`${subscription.userId} IN (${guestId}, ${accountId})`);
  const theirs = plans.find((row) => row.userId === guestId);
  const ours = plans.find((row) => row.userId === accountId);
  const move = live(theirs) && !live(ours);
  if (live(theirs) && live(ours) && theirs?.stripeSubscriptionId) {
    if (!client) throw new Refused('billing_closed', 'Payments cannot be reached just now. Nothing was changed. Try again in a while.', 503);
    try {
      await cancelAndRefund(client, theirs.stripeSubscriptionId);
    } catch (error) {
      console.error(`A guest's second Pro plan (${theirs.stripeSubscriptionId}) could not be cancelled and refunded. Nothing was moved.`, error);
      throw new Refused('plan_not_cancelled', 'We could not cancel and refund the second plan just now. Nothing was changed. Try again in a while.', 502);
    }
  }
  const [g, a] = [guestId, accountId];
  await db.execute(sql`
    WITH
      o AS (UPDATE orders SET user_id = ${a} WHERE user_id = ${g}),
      was AS (DELETE FROM subscriptions WHERE user_id = ${g} RETURNING stripe_customer_id, stripe_subscription_id, status, current_period_end, ends_at),
      plan AS (
        INSERT INTO subscriptions (user_id, stripe_customer_id, stripe_subscription_id, status, current_period_end, ends_at)
        SELECT ${a}, stripe_customer_id, stripe_subscription_id, status, current_period_end, ends_at FROM was WHERE ${move}
        ON CONFLICT (user_id) DO UPDATE SET
          stripe_customer_id = excluded.stripe_customer_id,
          stripe_subscription_id = excluded.stripe_subscription_id,
          status = excluded.status,
          current_period_end = excluded.current_period_end,
          ends_at = excluded.ends_at,
          purchase_email = NULL,
          updated_at = now()
      )
    SELECT 1
  `);
  if (move && theirs?.stripeSubscriptionId && client) {
    // So Stripe's own record names the account too. The plan is found by its customer either way.
    await client.subscriptions.update(theirs.stripeSubscriptionId, { metadata: { user: accountUuid } }).catch(() => undefined);
  }
}

/** What an account's owner may say about the guest whose browser they logged in from. */
export type OfferAnswer = 'learning' | 'decline' | 'purchases' | 'cancel';

/**
 * The owner of an account answers what they were asked.
 *
 *   learning   bring over what was learned as a guest
 *   decline    leave it: just be logged in
 *   purchases  bring over the Pro plan and shop orders bought as that guest
 *   cancel     cancel the Pro plan bought as that guest, where it is
 *
 * Each is its own answer and none implies another. The guest is deleted only
 * once nothing is left on them.
 */
export async function answerOffer(account: SignedInUser, answer: OfferAnswer, client: Stripe | null = getStripe()): Promise<void> {
  const row = account.guest ? null : await offerRow(account.id);
  const both = row ? await pair(row.guestId, account.id) : null;
  if (!row || !both) throw new Refused('nothing_waiting', 'There is nothing waiting for this account.', 404);
  const db = await getDb();
  if (answer === 'learning') {
    await moveLearning(row.guestId, account.id);
    await noteGuest(both.from.uuid, 'registered');
  }
  if (answer === 'learning' || answer === 'decline') await db.update(guestOffer).set({ learningSettled: true }).where(eq(guestOffer.id, row.id));
  if (answer === 'purchases') await movePurchases(row.guestId, account.id, both.to.uuid, client);
  if (answer === 'cancel') {
    await endPlanOf(row.guestId, client).catch((error: unknown) => {
      console.error(`A guest's Pro plan could not be cancelled for the account that asked.`, error);
      throw new Refused('plan_not_cancelled', 'We could not cancel that plan just now. Try again in a while.', 502);
    });
  }
  await dropIfEmpty(row.guestId);
  // Nothing left to ask: the note has done its work. (If the guest was deleted, it went with them.)
  if (!(await offerFor(account.id))) await db.delete(guestOffer).where(eq(guestOffer.id, row.id));
}

/**
 * For whoever runs the site, helping a buyer who wrote in: moves a Pro bought
 * with no account, found by the address given at the checkout, to an account,
 * with what was learned beside it. It is for somebody who bought as a guest
 * and can no longer get to the browser they bought in, once they have shown
 * the purchase is theirs some other way. Nothing on the site does this by
 * itself.
 */
export async function moveForSupport(purchaseEmail: string, accountEmail: string, client: Stripe | null = getStripe()): Promise<void> {
  const db = await getDb();
  const bought = await guestPurchaseBy(purchaseEmail);
  const [guest] = bought ? await db.select({ id: user.id }).from(user).where(eq(user.uuid, bought.uuid)).limit(1) : [];
  const [to] = await db.select({ id: user.id }).from(user).where(and(eq(user.email, tidyEmail(accountEmail)), eq(user.isAnonymous, false))).limit(1);
  const both = guest && to ? await pair(guest.id, to.id) : null;
  if (!guest || !to || !both) throw new Refused('not_found', 'No guest purchase with that address, or no account with a proved address to move it to.', 404);
  await movePurchases(guest.id, to.id, both.to.uuid, client);
  await moveLearning(guest.id, to.id);
  await noteGuest(both.from.uuid, 'registered');
  await dropIfEmpty(guest.id);
}
