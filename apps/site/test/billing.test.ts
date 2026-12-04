import type Stripe from 'stripe';
import { eq } from 'drizzle-orm';
import { beforeAll, describe, expect, it } from 'vitest';
import { handleStripeEvent, tierOf } from '../src/server/billing';
import { getDb } from '../src/server/db';
import { subscription, user } from '../src/server/db/schema';
import { getMe } from '../src/server/learning';
import type { SignedInUser } from '../src/server/session';

// What Stripe's webhook does to an account's plan, against a real Postgres in
// memory. The events are made here in the shape Stripe sends them, and the
// client is a stand-in that only knows how to look a subscription up.

let buyer: SignedInUser;
let stranger: SignedInUser;

async function addUser(email: string): Promise<SignedInUser> {
  const db = await getDb();
  const [row] = await db.insert(user).values({ name: email, email, emailVerified: true }).returning();
  if (!row) throw new Error('no user');
  return { id: row.id, uuid: row.uuid, name: row.name, email: row.email, guest: row.isAnonymous };
}

const periodEnd = Math.floor(new Date('2027-01-04T00:00:00Z').getTime() / 1000);

/** A subscription as Stripe sends one now, with the period's end on its item. */
function sub(id: string, customer: string, status: string, named?: string): Stripe.Subscription {
  return { id, customer, status, metadata: named ? { user: named } : {}, items: { data: [{ current_period_end: periodEnd }] } } as unknown as Stripe.Subscription;
}

/** News from Stripe. What it says of a subscription is also what Stripe answers when asked how that subscription stands now. */
function event(type: string, object: unknown): Stripe.Event {
  const about = object as { id?: string; status?: string };
  if (type.startsWith('customer.subscription.') && about.id) known.set(about.id, object as Stripe.Subscription);
  return { type, data: { object } } as unknown as Stripe.Event;
}

const known = new Map<string, Stripe.Subscription>();
const client = { subscriptions: { retrieve: async (id: string) => known.get(id)! } } as unknown as Stripe;

beforeAll(async () => {
  buyer = await addUser('buyer@example.com');
  stranger = await addUser('stranger@example.com');
});

describe('buying Pro', () => {
  it('leaves an account on the free plan until Stripe says it has paid', async () => {
    // Going to the checkout makes the customer, and nothing more.
    const db = await getDb();
    await db.insert(subscription).values({ userId: buyer.id, stripeCustomerId: 'cus_buyer' });
    expect(await tierOf(buyer.id)).toBe('free');
  });

  it('switches Pro on when the checkout finishes, from the subscription the checkout names', async () => {
    known.set('sub_1', sub('sub_1', 'cus_buyer', 'active', buyer.uuid));
    await handleStripeEvent(event('checkout.session.completed', { subscription: 'sub_1', metadata: {} }), client);
    expect(await tierOf(buyer.id)).toBe('pro');
    expect((await getMe(buyer)).tier).toBe('pro');
    const db = await getDb();
    const [row] = await db.select().from(subscription).where(eq(subscription.userId, buyer.id));
    expect(row).toMatchObject({ stripeSubscriptionId: 'sub_1', status: 'active' });
    expect(row?.currentPeriodEnd?.toISOString()).toBe('2027-01-04T00:00:00.000Z');
    expect(await tierOf(stranger.id)).toBe('free');
  });

  it('is not undone by the same news arriving twice, or by the subscription being announced as well', async () => {
    await handleStripeEvent(event('checkout.session.completed', { subscription: 'sub_1', metadata: {} }), client);
    await handleStripeEvent(event('customer.subscription.created', sub('sub_1', 'cus_buyer', 'active', buyer.uuid)), client);
    const db = await getDb();
    expect(await db.select().from(subscription).where(eq(subscription.userId, buyer.id))).toHaveLength(1);
    expect(await tierOf(buyer.id)).toBe('pro');
  });

  it('keeps Pro while a card is being tried again, and ends it when the plan is cancelled', async () => {
    await handleStripeEvent(event('customer.subscription.updated', sub('sub_1', 'cus_buyer', 'past_due', buyer.uuid)), client);
    expect(await tierOf(buyer.id)).toBe('pro');
    await handleStripeEvent(event('customer.subscription.deleted', sub('sub_1', 'cus_buyer', 'canceled', buyer.uuid)), client);
    expect(await tierOf(buyer.id)).toBe('free');
  });

  it('finds the account by the name on the subscription when no customer was kept for it', async () => {
    await handleStripeEvent(event('customer.subscription.created', sub('sub_2', 'cus_new', 'active', stranger.uuid)), client);
    expect(await tierOf(stranger.id)).toBe('pro');
  });

  it('leaves alone a subscription that names nobody here, and news it does not know', async () => {
    await handleStripeEvent(event('customer.subscription.created', sub('sub_3', 'cus_nobody', 'active')), client);
    await handleStripeEvent(event('customer.subscription.created', sub('sub_4', 'cus_other', 'active', '00000000-0000-4000-8000-000000000000')), client);
    await handleStripeEvent(event('invoice.paid', { customer: 'cus_buyer' }), client);
    const db = await getDb();
    expect(await db.select().from(subscription)).toHaveLength(2);
  });
});
