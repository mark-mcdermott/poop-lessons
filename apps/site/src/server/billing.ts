import { tierForStripeStatus, type Tier } from '@pooplessons/lessons';
import { STRIPE_API_URL, STRIPE_PRICE_ID, STRIPE_SECRET_KEY } from 'astro:env/server';
import { eq } from 'drizzle-orm';
import Stripe from 'stripe';
import { getDb } from './db';
import { subscription, user } from './db/schema';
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

/** Stripe's page for buying Pro. The account comes back to its own page either way. */
export async function createCheckoutUrl(account: SignedInUser, origin: string): Promise<string> {
  const client = getStripe();
  if (!client || !STRIPE_PRICE_ID) throw CLOSED;
  if ((await tierOf(account.id)) === 'pro') throw new Refused('already_pro', 'This account is already on Pro.', 409);
  const checkout = await client.checkout.sessions.create({
    mode: 'subscription',
    customer: await customerFor(account, client),
    line_items: [{ price: STRIPE_PRICE_ID, quantity: 1 }],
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
export async function createPortalUrl(account: SignedInUser, origin: string): Promise<string> {
  const client = getStripe();
  if (!client) throw CLOSED;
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

/** Writes a subscription's state from Stripe onto the account it belongs to. One Stripe does not know is left alone. */
async function applySubscription(sub: Stripe.Subscription): Promise<void> {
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
    updatedAt: new Date(),
  };
  const updated = await db.update(subscription).set(state).where(eq(subscription.stripeCustomerId, customer)).returning({ id: subscription.id });
  if (updated.length > 0) return;

  // No row has that customer. The subscription still names its account.
  const named = sub.metadata?.user;
  if (!named) return;
  const [owner] = await db.select({ id: user.id }).from(user).where(eq(user.uuid, named)).limit(1);
  if (!owner) return;
  await db.insert(subscription).values({ userId: owner.id, ...state }).onConflictDoUpdate({ target: subscription.userId, set: state });
}

/** What the webhook does with an event Stripe signed. Anything it does not know is ignored. */
export async function handleStripeEvent(event: Stripe.Event, client: Stripe): Promise<void> {
  if (event.type === 'checkout.session.completed') {
    const bought = event.data.object.subscription;
    if (bought) await applySubscription(typeof bought === 'string' ? await client.subscriptions.retrieve(bought) : bought);
  }
  if (
    event.type === 'customer.subscription.created' ||
    event.type === 'customer.subscription.updated' ||
    event.type === 'customer.subscription.deleted'
  ) {
    await applySubscription(event.data.object);
  }
}
