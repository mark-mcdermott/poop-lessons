import { tierForStripeStatus, type Tier } from '@pooplessons/lessons';
import { STRIPE_API_URL, STRIPE_PRICE_ID, STRIPE_SECRET_KEY } from 'astro:env/server';
import { and, desc, eq, sql } from 'drizzle-orm';
import Stripe from 'stripe';
import { getDb } from './db';
import { order, subscription, user } from './db/schema';
import { guestLimits, noteGuest, tidyEmail } from './guests';
import type { SignedInUser } from './session';
import { Refused } from './site';

// The paid plan: Stripe's hosted checkout to start it, Stripe's portal to
// change or end it, and a webhook that keeps the subscription's status here in
// step. The plan is read from that status each time it is needed. From
// Fullstack Wolfpack's `server/billing.ts`.

let stripe: Stripe | null = null;

/** STRIPE_API_URL points the client somewhere other than Stripe. Only tests set it. */
function apiHost(): Pick<Stripe.StripeConfig, 'host' | 'port' | 'protocol'> {
  if (!STRIPE_API_URL) return {};
  const url = new URL(STRIPE_API_URL);
  return { host: url.hostname, port: url.port, protocol: url.protocol === 'http:' ? 'http' : 'https' };
}

/** The Stripe client, or null while there is no key. Made on first use. */
export function getStripe(): Stripe | null {
  if (!STRIPE_SECRET_KEY) return null;
  stripe ??= new Stripe(STRIPE_SECRET_KEY, apiHost());
  return stripe;
}

/** Whether Pro can be bought: there is a key, and a price to sell. */
export function billingOpen(): boolean {
  return Boolean(STRIPE_SECRET_KEY && STRIPE_PRICE_ID);
}

const CLOSED = new Refused('billing_closed', 'Pro is not on sale yet.', 503);

/** What Pro costs, as Stripe has it: the amount in the currency's smallest unit, and how often. */
export interface ProPrice {
  cents: number;
  currency: string;
  /** "month", "year" and so on, with how many of them when it is not every one. */
  every: string;
  count: number;
}

let price: { found: ProPrice; at: number } | null = null;
/** How long a price read from Stripe is believed before it is read again. */
const PRICE_KEPT_MS = 10 * 60 * 1000;

/**
 * What Pro costs. It is read from Stripe and not written down here, so the
 * page can never say one price while the checkout charges another. Null
 * while Pro is not on sale, or when Stripe cannot say just now: the page
 * then names no price, and the checkout still shows it.
 */
export async function proPrice(now: number = Date.now()): Promise<ProPrice | null> {
  const client = getStripe();
  if (!client || !STRIPE_PRICE_ID) return null;
  if (price && now - price.at < PRICE_KEPT_MS) return price.found;
  try {
    const read = await client.prices.retrieve(STRIPE_PRICE_ID);
    if (read.unit_amount === null || !read.recurring) return null;
    price = { found: { cents: read.unit_amount, currency: read.currency, every: read.recurring.interval, count: read.recurring.interval_count }, at: now };
    return price.found;
  } catch (error) {
    console.error('The price of Pro could not be read from Stripe.', error);
    return null;
  }
}

/** The plan an account is on, from its subscription's status. No subscription is the free plan. */
export async function tierOf(userId: number): Promise<Tier> {
  const db = await getDb();
  const [row] = await db.select({ status: subscription.status }).from(subscription).where(eq(subscription.userId, userId)).limit(1);
  return tierForStripeStatus(row?.status);
}

async function customerFor(account: SignedInUser, client: Stripe): Promise<string> {
  const db = await getDb();
  const [row] = await db
    .select({ stripeCustomerId: subscription.stripeCustomerId })
    .from(subscription)
    .where(eq(subscription.userId, account.id))
    .limit(1);
  if (row?.stripeCustomerId) return row.stripeCustomerId;
  // Stripe hears of the account by its uuid, as everything outside the server does.
  const customer = await client.customers.create({ email: account.email, metadata: { user: account.uuid } });
  await db
    .insert(subscription)
    .values({ userId: account.id, stripeCustomerId: customer.id })
    .onConflictDoUpdate({ target: subscription.userId, set: { stripeCustomerId: customer.id, updatedAt: new Date() } });
  return customer.id;
}

/** When somebody's Pro next renews, or, if they have cancelled, when it ends. Both null for somebody not on Pro. */
export async function planDatesOf(userId: number): Promise<{ renewsAt: string | null; endsAt: string | null }> {
  const db = await getDb();
  const [row] = await db.select().from(subscription).where(eq(subscription.userId, userId)).limit(1);
  if (!row || tierForStripeStatus(row.status) !== 'pro') return { renewsAt: null, endsAt: null };
  return { renewsAt: row.endsAt ? null : (row.currentPeriodEnd?.toISOString() ?? null), endsAt: row.endsAt?.toISOString() ?? null };
}

/** The address a guest gave at the checkout, if they bought Pro and have not yet made it an account. */
export async function purchaseEmailOf(userId: number): Promise<string | null> {
  const db = await getDb();
  const [row] = await db.select({ email: subscription.purchaseEmail }).from(subscription).where(eq(subscription.userId, userId)).limit(1);
  return row?.email ?? null;
}

/**
 * Stripe's page for buying Pro. The account comes back to its own page either way.
 *
 * A guest can buy too, with no account made first: Stripe is given no address
 * for them and asks for one itself, with the card. What is bought is tied to
 * the guest by their id, which the subscription carries, so the webhook finds
 * them with no address at all.
 */
export async function createCheckoutUrl(
  account: SignedInUser,
  origin: string,
  { client = getStripe(), price = STRIPE_PRICE_ID }: { client?: Stripe | null; price?: string } = {},
): Promise<string> {
  if (!client || !price) throw CLOSED;
  // One plan each. A second is refused here, before any money moves; the webhook has its own guard for two that race.
  if ((await tierOf(account.id)) === 'pro') throw new Refused('already_pro', 'This account is already on Pro.', 409);
  if (account.guest) {
    // Buying with no account has a switch of its own. Off, a guest is asked to make an account first; nobody who has bought is touched.
    if (!(await guestLimits()).proOpen) throw new Refused('guest_pro_closed', 'Make a free account first, then you can go Pro from it.', 403);
    // Noted before they leave for Stripe: from here on this guest is never cleared out for being idle.
    const db = await getDb();
    await db.insert(subscription).values({ userId: account.id }).onConflictDoNothing();
  }
  const checkout = await client.checkout.sessions.create({
    mode: 'subscription',
    // A guest's address is made up: Stripe is not given it, and makes the customer itself from what the buyer types.
    ...(account.guest ? {} : { customer: await customerFor(account, client) }),
    line_items: [{ price, quantity: 1 }],
    client_reference_id: account.uuid,
    subscription_data: { metadata: { user: account.uuid } },
    allow_promotion_codes: true,
    success_url: `${origin}/settings/?checkout=done`,
    cancel_url: `${origin}/settings/?checkout=cancelled`,
  });
  if (!checkout.url) throw new Error('Stripe made a checkout with no address to send the buyer to.');
  return checkout.url;
}

/** Stripe's page for changing the card or ending the plan. */
export async function createPortalUrl(account: SignedInUser, origin: string, client: Stripe | null = getStripe()): Promise<string> {
  if (!client) throw CLOSED;
  // A guest who bought can always change or cancel from the browser they bought in, with no account made: holding
  // that browser is what shows the purchase is theirs. A guest who bought nothing has no customer and nothing to manage.
  if (account.guest) {
    const db = await getDb();
    const [row] = await db.select({ customer: subscription.stripeCustomerId }).from(subscription).where(eq(subscription.userId, account.id)).limit(1);
    if (!row?.customer) throw new Refused('no_plan', 'There is no plan to change here.', 409);
  }
  const db = await getDb();
  const [row] = await db
    .select({ stripeCustomerId: subscription.stripeCustomerId })
    .from(subscription)
    .where(eq(subscription.userId, account.id))
    .limit(1);
  if (!row?.stripeCustomerId) throw new Refused('no_subscription', 'This account has no plan to manage.', 404);
  const portal = await client.billingPortal.sessions.create({ customer: row.stripeCustomerId, return_url: `${origin}/settings/` });
  return portal.url;
}

function customerId(customer: string | Stripe.Customer | Stripe.DeletedCustomer): string {
  return typeof customer === 'string' ? customer : customer.id;
}

/** The mark put on a plan at Stripe before it is cancelled as somebody's second. A cancelled plan that carries it is owed its refund. */
const SECOND_PLAN = 'second_plan';

/**
 * Ends a subscription that should never have been, and gives the money back:
 * a second plan for somebody who has one, which no check before the checkout
 * can always stop. It throws if it could not finish.
 *
 * It can be run again after stopping part way, and as often as Stripe repeats
 * its news, and comes to the same thing. Stripe is asked how the plan stands
 * before it is cancelled, and what has been refunded before anything is, and
 * Stripe itself will not refund a payment twice. Before it is cancelled the
 * plan is marked, at Stripe, as a second one: so that if the refund is cut
 * short, the next news of that plan finishes it (see `applySubscription`).
 */
export async function cancelAndRefund(client: Stripe, subscriptionId: string): Promise<void> {
  let sub = await client.subscriptions.retrieve(subscriptionId);
  if (sub.status !== 'canceled') {
    if (sub.metadata?.[SECOND_PLAN] !== 'yes') await client.subscriptions.update(subscriptionId, { metadata: { [SECOND_PLAN]: 'yes' } });
    try {
      sub = await client.subscriptions.cancel(subscriptionId);
    } catch (error) {
      // Cancelled a moment ago by another hand: asked again, Stripe says so.
      sub = await client.subscriptions.retrieve(subscriptionId);
      if (sub.status !== 'canceled') throw error;
    }
  }
  const invoice = typeof sub.latest_invoice === 'string' ? sub.latest_invoice : sub.latest_invoice?.id;
  if (!invoice) return;
  const paid = await client.invoicePayments.list({ invoice, limit: 10 });
  for (const one of paid.data) {
    const intent = one.payment?.payment_intent;
    if (!intent) continue;
    const payment_intent = typeof intent === 'string' ? intent : intent.id;
    const already = await client.refunds.list({ payment_intent, limit: 1 });
    if (already.data.length > 0) continue;
    try {
      await client.refunds.create({ payment_intent, reason: 'duplicate' });
    } catch (error) {
      if ((error as { code?: string }).code !== 'charge_already_refunded') throw error;
    }
  }
}

/** What applying a subscription came to, for whoever acts on it next. */
interface Applied {
  /** The account the subscription is now on, or null when it is on none. */
  owner: { id: number; uuid: string; guest: boolean; email: string } | null;
  /** Whether Pro is on because of it. */
  active: boolean;
}

/**
 * Writes a subscription's state from Stripe onto the account it belongs to.
 * One Stripe does not know is left alone.
 *
 * Nobody has two plans. News of an active subscription for an account that
 * already has another active one is not written down: the newcomer is
 * cancelled and refunded, and the one on file stands. Stripe is asked first
 * whether the one on file really is still going, since news can come late
 * and out of order: if it is over, the newcomer takes its place. And late
 * news of a subscription that is not the one on file, and is over, changes
 * nothing. If Stripe cannot be reached this throws, and Stripe sends the
 * news again later.
 */
async function applySubscription(sub: Stripe.Subscription, client: Stripe): Promise<Applied> {
  const db = await getDb();
  const customer = customerId(sub.customer);
  // Stripe moved the period's end from the subscription onto its items. Read whichever is there.
  const periodEnd =
    (sub as { current_period_end?: number }).current_period_end ??
    (sub.items?.data[0] as { current_period_end?: number } | undefined)?.current_period_end;
  const state = {
    stripeCustomerId: customer,
    stripeSubscriptionId: sub.id,
    status: sub.status,
    currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
    // Cancelled, and running until what was paid for is used up: when that is. Stripe gives the moment, or says only
    // "at the period's end", depending on its version.
    endsAt: sub.cancel_at ? new Date(sub.cancel_at * 1000) : sub.cancel_at_period_end && periodEnd ? new Date(periodEnd * 1000) : null,
    updatedAt: new Date(),
  };
  const active = tierForStripeStatus(sub.status) === 'pro';
  // A second plan that was cancelled here, perhaps with its refund cut short: the refund is finished now. Done already, this does nothing.
  if (sub.status === 'canceled' && sub.metadata?.[SECOND_PLAN] === 'yes') await cancelAndRefund(client, sub.id);
  const who = { id: user.id, uuid: user.uuid, guest: user.isAnonymous, email: user.email };

  // Whose it is: the account that has this customer, or failing that the one the subscription names.
  let [found] = await db.select({ row: subscription, owner: who }).from(subscription).innerJoin(user, eq(user.id, subscription.userId)).where(eq(subscription.stripeCustomerId, customer)).limit(1);
  let owner = found?.owner ?? null;
  if (!owner) {
    const named = sub.metadata?.user;
    if (!named) return { owner: null, active };
    const [byName] = await db.select(who).from(user).where(eq(user.uuid, named)).limit(1);
    if (!byName) return { owner: null, active };
    owner = byName;
    [found] = await db.select({ row: subscription, owner: who }).from(subscription).innerJoin(user, eq(user.id, subscription.userId)).where(eq(subscription.userId, byName.id)).limit(1);
  }

  const onFile = found?.row;
  const another = Boolean(onFile?.stripeSubscriptionId) && onFile?.stripeSubscriptionId !== sub.id;
  if (another && active && onFile?.stripeSubscriptionId && tierForStripeStatus(onFile.status) === 'pro') {
    const kept = await client.subscriptions.retrieve(onFile.stripeSubscriptionId);
    if (tierForStripeStatus(kept.status) === 'pro') {
      await cancelAndRefund(client, sub.id);
      return { owner, active: true };
    }
    // The plan on file ended and the news of it has not come yet. The newcomer is the only plan: it is written down below.
  }
  if (another && !active) return { owner, active: tierForStripeStatus(onFile?.status) === 'pro' };

  await db.insert(subscription).values({ userId: owner.id, ...state }).onConflictDoUpdate({ target: subscription.userId, set: state });
  if (active) await noteGuest(owner.uuid, 'pro');
  return { owner, active };
}

/**
 * A guest who has bought Pro, and has not made it an account, by the address
 * they gave at the checkout: the newest such purchase that is still on. It is
 * how somebody who has lost the browser they bought in is found again.
 */
export async function guestPurchaseBy(email: string): Promise<{ uuid: string; email: string } | null> {
  const db = await getDb();
  const rows = await db
    .select({ uuid: user.uuid, email: user.email, status: subscription.status })
    .from(subscription)
    .innerJoin(user, eq(user.id, subscription.userId))
    .where(and(eq(subscription.purchaseEmail, tidyEmail(email)), eq(user.isAnonymous, true)))
    .orderBy(desc(subscription.updatedAt));
  const on = rows.find((row) => tierForStripeStatus(row.status) === 'pro');
  return on ? { uuid: on.uuid, email: on.email } : null;
}

/**
 * Ends somebody's plan because they are being deleted, so that nobody is
 * charged for an account that is gone. It throws when there is a plan and it
 * could not be ended: the deleting then does not happen.
 */
export async function endPlanOf(userId: number, client: Stripe | null = getStripe()): Promise<void> {
  const db = await getDb();
  const [row] = await db.select().from(subscription).where(eq(subscription.userId, userId)).limit(1);
  if (!row?.stripeSubscriptionId || ['canceled', 'incomplete_expired'].includes(row.status ?? 'canceled')) return;
  if (!client) throw CLOSED;
  await client.subscriptions.cancel(row.stripeSubscriptionId);
  await db.update(subscription).set({ status: 'canceled', updatedAt: new Date() }).where(eq(subscription.userId, userId));
}

/** Sends a guest who has just bought the link that makes it an account. Given by whoever can build links, so this file need not. */
export type TellBuyer = (guest: { uuid: string; email: string }, purchaseEmail: string) => Promise<void>;

/** What the webhook does with an event Stripe signed. Anything it does not know is ignored. */
export async function handleStripeEvent(event: Stripe.Event, client: Stripe, tellBuyer?: TellBuyer): Promise<void> {
  if (event.type === 'checkout.session.completed') {
    const bought = event.data.object.subscription;
    if (!bought) return;
    // Asked of Stripe as it stands now, not as it stood when the news was written: news can be late, and come twice.
    const { owner, active } = await applySubscription(await client.subscriptions.retrieve(typeof bought === 'string' ? bought : bought.id), client);
    // A guest bought with no account. The address Stripe collected is kept, and a link goes to it that makes this an
    // account. Stripe sends its news more than once: the link is sent the first time the address is heard, and not again.
    const email = event.data.object.customer_details?.email;
    if (owner?.guest && active && email) {
      const db = await getDb();
      const heard = await db
        .update(subscription)
        .set({ purchaseEmail: tidyEmail(email) })
        .where(and(eq(subscription.userId, owner.id), sql`${subscription.purchaseEmail} IS DISTINCT FROM ${tidyEmail(email)}`))
        .returning({ id: subscription.id });
      if (heard.length > 0 && tellBuyer) {
        await tellBuyer(owner, tidyEmail(email)).catch((error: unknown) => console.error(`A guest bought Pro and the link to ${email} was not sent. They can ask for it from the log in page.`, error));
      }
    }
    return;
  }
  if (
    event.type === 'customer.subscription.created' ||
    event.type === 'customer.subscription.updated' ||
    event.type === 'customer.subscription.deleted'
  ) {
    // The same: an old "active" that arrives after a "canceled" must not switch Pro back on.
    await applySubscription(await client.subscriptions.retrieve(event.data.object.id), client);
  }
}

/** Whether there is anything bought on somebody: a plan, a checkout they went to, or an order from the shop. */
export async function holdsPurchase(userId: number): Promise<boolean> {
  const db = await getDb();
  const [plan] = await db.select({ id: subscription.id }).from(subscription).where(eq(subscription.userId, userId)).limit(1);
  if (plan) return true;
  const [bought] = await db.select({ id: order.id }).from(order).where(eq(order.userId, userId)).limit(1);
  return Boolean(bought);
}
