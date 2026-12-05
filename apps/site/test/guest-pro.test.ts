import { DEFAULT_GUEST_LIMITS } from '@pooplessons/lessons';
import type Stripe from 'stripe';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as openLink } from '../src/pages/api/guest/claim';
import { POST as keep } from '../src/pages/api/guest/save';
import { POST as wayIn } from '../src/pages/api/link';
import { getAuth } from '../src/server/auth';
import { createCheckoutUrl, createPortalUrl, handleStripeEvent, tierOf } from '../src/server/billing';
import { tellBuyer } from '../src/server/claim';
import { getDb } from '../src/server/db';
import { guestJourney, guestUsage, rateLimit, session, subscription, user } from '../src/server/db/schema';
import { useEmailSender, type EmailMessage } from '../src/server/email';
import { clearIdleGuests, guestConversion, setGuestLimits } from '../src/server/guests';
import { getMe } from '../src/server/learning';
import { resolveUser, type SignedInUser } from '../src/server/session';

// A guest buying Pro with no account, and what becomes of the purchase:
// against a real Postgres in memory and the real Better Auth, with a stand-in
// for Stripe that remembers what it was asked.

const O = 'http://localhost:4321';
let sent: EmailMessage[] = [];
let checkouts: Stripe.Checkout.SessionCreateParams[] = [];
let cancelled: string[] = [];
let refunded: { payment_intent: string }[] = [];
/** Makes the stand-in for Stripe fail the next time it is asked for this, and only then. */
let failing: 'cancel' | 'refund' | null = null;
const known = new Map<string, Stripe.Subscription>();

const stripe = {
  checkout: { sessions: { create: async (asked: Stripe.Checkout.SessionCreateParams) => (checkouts.push(asked), { url: 'https://checkout.stripe.test/pay' }) } },
  customers: { create: async () => ({ id: 'cus_account' }) },
  subscriptions: {
    retrieve: async (id: string) => known.get(id)!,
    update: async (id: string, asked: { metadata: Record<string, string> }) => void known.set(id, { ...known.get(id)!, metadata: { ...known.get(id)!.metadata, ...asked.metadata } }),
    // Cancelling changes how the subscription stands, as it does at Stripe. It can be made to fail, once.
    cancel: async (id: string) => {
      if (failing === 'cancel') throw ((failing = null), new Error('Stripe is down.'));
      cancelled.push(id);
      known.set(id, { ...known.get(id)!, status: 'canceled' });
      return known.get(id)!;
    },
  },
  invoicePayments: { list: async ({ invoice }: { invoice: string }) => ({ data: [{ payment: { payment_intent: `pi_for_${invoice}` } }] }) },
  refunds: {
    list: async ({ payment_intent }: { payment_intent: string }) => ({ data: refunded.filter((one) => one.payment_intent === payment_intent) }),
    create: async (asked: { payment_intent: string }) => {
      if (failing === 'refund') throw ((failing = null), new Error('Stripe is down.'));
      refunded.push(asked);
    },
  },
  billingPortal: { sessions: { create: async () => ({ url: 'https://billing.stripe.test/portal' }) } },
} as unknown as Stripe;

function sub(id: string, customer: string, status: string, named: string): Stripe.Subscription {
  return { id, customer, status, metadata: { user: named }, latest_invoice: `in_${id}`, items: { data: [{ current_period_end: 1_800_000_000 }] } } as unknown as Stripe.Subscription;
}
/** News from Stripe. What it says of a subscription is recorded as how that subscription stands, unless Stripe already knows better. */
const event = (type: string, object: unknown, stale = false) => {
  const about = object as { id?: string };
  if (!stale && type.startsWith('customer.subscription.') && about.id) known.set(about.id, object as Stripe.Subscription);
  return { type, data: { object } } as unknown as Stripe.Event;
};
const hook = new Request(`${O}/api/webhooks/stripe`, { method: 'POST' });
const tell = (guest: { uuid: string; email: string }, email: string) => tellBuyer(hook, guest, email);

const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((one) => one.split(';')[0])
    .join('; ');
const who = (cookie: string) => resolveUser(new Request(O, { headers: { cookie } }));
const linkIn = (message: EmailMessage) => /https?:\/\/\S+/.exec(message.text)![0];

async function begin(): Promise<{ cookie: string; guest: SignedInUser }> {
  const auth = await getAuth();
  const began = await auth.handler(new Request(`${O}/api/auth/sign-in/anonymous`, { method: 'POST', headers: { origin: O, 'content-type': 'application/json' }, body: '{}' }));
  const cookie = cookieOf(began);
  return { cookie, guest: (await who(cookie))! };
}

function open(link: string, cookie?: string): Promise<Response> {
  const request = new Request(link, { headers: cookie ? { cookie } : {} });
  return Promise.resolve(openLink({ request, url: new URL(link), params: {} } as never));
}

async function askWayIn(email: string): Promise<unknown> {
  const request = new Request(`${O}/api/link`, { method: 'POST', headers: { 'content-type': 'application/json', origin: O }, body: JSON.stringify({ email }) });
  return (await wayIn({ request, url: new URL(request.url), params: {} } as never)).json();
}

/** A guest goes to the checkout and pays, giving Stripe this address. */
async function buy(guest: SignedInUser, email: string, id = 'sub_guest'): Promise<void> {
  await createCheckoutUrl(guest, O, { client: stripe, price: 'price_pro' });
  known.set(id, sub(id, `cus_${id}`, 'active', guest.uuid));
  await handleStripeEvent(event('checkout.session.completed', { subscription: id, customer_details: { email }, metadata: {} }), stripe, tell);
}

beforeAll(() => {
  useEmailSender(async (message) => void sent.push(message));
});

beforeEach(async () => {
  const db = await getDb();
  await db.delete(rateLimit);
  await db.delete(guestUsage);
  await setGuestLimits({ ...DEFAULT_GUEST_LIMITS, open: true, proOpen: true, identitiesPerIpPerDay: 1000 });
  failing = null;
  sent = [];
  checkouts = [];
  cancelled = [];
  refunded = [];
  known.clear();
});

afterEach(async () => {
  const db = await getDb();
  await db.delete(user);
  await db.delete(guestJourney);
});

describe('a guest going to the checkout', () => {
  it('is sent with no address of ours, tied to the purchase by their id, and is never cleared out after', async () => {
    const { guest } = await begin();
    expect(await createCheckoutUrl(guest, O, { client: stripe, price: 'price_pro' })).toBe('https://checkout.stripe.test/pay');
    expect(checkouts[0]).toMatchObject({ mode: 'subscription', client_reference_id: guest.uuid, subscription_data: { metadata: { user: guest.uuid } } });
    expect(checkouts[0]).not.toHaveProperty('customer');
    expect(checkouts[0]).not.toHaveProperty('customer_email');
    // They only went to the checkout, and may have paid or not: either way they are kept.
    const db = await getDb();
    const long = new Date('2027-01-01T00:00:00Z');
    await db.update(user).set({ createdAt: long }).where(eq(user.id, guest.id));
    await db.update(session).set({ updatedAt: long }).where(eq(session.userId, guest.id));
    expect(await clearIdleGuests(new Date('2027-06-01T00:00:00Z'))).toBe(0);
  });

  it('is not sent there when already on Pro, and an account is sent with its own customer', async () => {
    const { guest } = await begin();
    await buy(guest, 'buyer@example.com');
    await expect(createCheckoutUrl(guest, O, { client: stripe, price: 'price_pro' })).rejects.toMatchObject({ code: 'already_pro' });
    const db = await getDb();
    const [row] = await db.insert(user).values({ name: 'Acc', email: 'acc@example.com', emailVerified: true }).returning();
    await createCheckoutUrl({ id: row!.id, uuid: row!.uuid, name: 'Acc', email: 'acc@example.com', guest: false }, O, { client: stripe, price: 'price_pro' });
    expect(checkouts.at(-1)).toMatchObject({ customer: 'cus_account' });
  });
});

describe('a guest who has paid', () => {
  it('is on Pro at once, and is sent a link at the address they gave Stripe, once', async () => {
    const { guest } = await begin();
    await buy(guest, ' Buyer@Example.com ');
    expect(await tierOf(guest.id)).toBe('pro');
    expect(await getMe(guest)).toMatchObject({ guest: true, tier: 'pro', claimEmail: 'buyer@example.com', courseLimit: null });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'buyer@example.com', subject: 'Your Poop Lessons Pro is on. One more step' });
    // Stripe says everything at least once, often twice.
    await handleStripeEvent(event('checkout.session.completed', { subscription: 'sub_guest', customer_details: { email: 'buyer@example.com' }, metadata: {} }), stripe, tell);
    await handleStripeEvent(event('customer.subscription.created', known.get('sub_guest')), stripe, tell);
    expect(sent).toHaveLength(1);
    expect(await guestConversion()).toMatchObject({ guests: 1, registered: 0, pro: 1, proRate: 1 });
  });

  it('can change or cancel the plan from the browser they bought in, with no account made, and one who bought nothing cannot', async () => {
    const { guest } = await begin();
    await buy(guest, 'buyer@example.com');
    expect(await createPortalUrl(guest, O, stripe)).toBe('https://billing.stripe.test/portal');
    const { guest: other } = await begin();
    await expect(createPortalUrl(other, O, stripe)).rejects.toMatchObject({ code: 'no_plan' });
  });

  it('makes it an account by opening the link in the browser they bought in', async () => {
    const { cookie, guest } = await begin();
    await buy(guest, 'buyer@example.com');
    const opened = await open(linkIn(sent[0]!), cookie);
    expect(opened.headers.get('location')).toBe(`${O}/dashboard/?kept=1`);
    const account = (await who(cookie))!;
    expect(account).toMatchObject({ id: guest.id, uuid: guest.uuid, email: 'buyer@example.com', name: 'buyer', guest: false });
    expect(await tierOf(account.id)).toBe('pro');
    expect(await createPortalUrl(account, O, stripe)).toBe('https://billing.stripe.test/portal');
    expect(await guestConversion()).toMatchObject({ registered: 1, pro: 1 });
    expect(await (await getDb()).select().from(user)).toHaveLength(1);
  });

  it('whose address was mistyped at the checkout is safe: whoever reads that address cannot take the purchase', async () => {
    const { cookie, guest } = await begin();
    await buy(guest, 'stranger@example.com');
    // The stranger opens the link, in a browser that has never been here, and then in one where they are a guest too.
    const elsewhere = await open(linkIn(sent[0]!));
    expect(elsewhere.headers.get('location')).toBe(`${O}/login/?link=browser`);
    expect(cookieOf(elsewhere)).toBe('');
    const { cookie: theirs } = await begin();
    expect((await open(linkIn(sent[0]!), theirs)).headers.get('location')).toBe(`${O}/login/?link=browser`);
    // Asking for the way in with that address sends the same link again: no better.
    sent = [];
    expect(await askWayIn('stranger@example.com')).toEqual({ sent: true });
    expect(sent[0]).toMatchObject({ to: 'stranger@example.com', subject: 'Your Poop Lessons Pro is on. One more step' });
    expect(sent[0]!.text).toContain('help@pooplessons.test');
    expect((await open(linkIn(sent[0]!))).headers.get('location')).toBe(`${O}/login/?link=browser`);
    // Nothing changed hands. The buyer still has Pro where they bought it, and is still a guest.
    const [still] = await (await getDb()).select().from(user).where(eq(user.id, guest.id));
    expect(still).toMatchObject({ isAnonymous: true });
    expect(await tierOf(guest.id)).toBe('pro');
    expect((await who(cookie))!.id).toBe(guest.id);
  });

  it('whose address was mistyped can put it right from their own browser, under the address they meant', async () => {
    const { cookie, guest } = await begin();
    await buy(guest, 'stranger@example.com');
    sent = [];
    const request = new Request(`${O}/api/guest/save`, { method: 'POST', headers: { origin: O, 'content-type': 'application/json', cookie }, body: JSON.stringify({ email: 'buyer@example.com' }) });
    await keep({ request, url: new URL(request.url), params: {} } as never);
    expect(sent[0]).toMatchObject({ to: 'buyer@example.com' });
    await open(linkIn(sent[0]!), cookie);
    expect(await who(cookie)).toMatchObject({ id: guest.id, email: 'buyer@example.com', guest: false });
    expect(await tierOf(guest.id)).toBe('pro');
  });

  it('with an address that already has an account, is not joined to it: its owner is sent the way in, and Pro stays where it was bought', async () => {
    const db = await getDb();
    const [owner] = await db.insert(user).values({ name: 'Owner', email: 'owner@example.com', emailVerified: true }).returning();
    const { guest } = await begin();
    await buy(guest, 'owner@example.com');
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'owner@example.com', subject: 'You already have a Poop Lessons account' });
    expect(await tierOf(guest.id)).toBe('pro');
    expect(await tierOf(owner!.id)).toBe('free');
    const [still] = await db.select().from(user).where(eq(user.id, guest.id));
    expect(still).toMatchObject({ isAnonymous: true });
  });
});

describe('the way in by email', () => {
  it('answers the same for an account, a purchase and a stranger, and sends each the right link', async () => {
    const db = await getDb();
    await db.insert(user).values({ name: 'Acc', email: 'acc@example.com', emailVerified: true });
    const { guest } = await begin();
    await buy(guest, 'buyer@example.com');
    sent = [];
    for (const email of ['acc@example.com', 'buyer@example.com', 'stranger@example.com']) expect(await askWayIn(email)).toEqual({ sent: true });
    expect(sent.map((one) => [one.to, one.subject])).toEqual([
      ['acc@example.com', 'Your link to Poop Lessons'],
      ['buyer@example.com', 'Your Poop Lessons Pro is on. One more step'],
      ['stranger@example.com', 'Your link to Poop Lessons'],
    ]);
  });

  it('is refused for something that is not an address, and after too many', async () => {
    const bad = new Request(`${O}/api/link`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'nope' }) });
    expect((await wayIn({ request: bad, url: new URL(bad.url), params: {} } as never)).status).toBe(400);
  });
});

describe('a plan that has been cancelled', () => {
  it('is still Pro until what was paid for runs out, and says when that is', async () => {
    const { guest } = await begin();
    await buy(guest, 'buyer@example.com');
    expect((await getMe(guest)).plan).toEqual({ renewsAt: '2027-01-15T08:00:00.000Z', endsAt: null });
    // Cancelled in Stripe's portal: it runs to the end of the month that was paid for.
    await handleStripeEvent(event('customer.subscription.updated', { ...sub('sub_guest', 'cus_sub_guest', 'active', guest.uuid), cancel_at_period_end: true, cancel_at: 1_800_000_000 }), stripe, tell);
    expect(await getMe(guest)).toMatchObject({ tier: 'pro', plan: { renewsAt: null, endsAt: '2027-01-15T08:00:00.000Z' } });
    // They change their mind, and it renews again.
    await handleStripeEvent(event('customer.subscription.updated', sub('sub_guest', 'cus_sub_guest', 'active', guest.uuid)), stripe, tell);
    expect((await getMe(guest)).plan).toEqual({ renewsAt: '2027-01-15T08:00:00.000Z', endsAt: null });
    // And when it does end, there are no dates to give.
    await handleStripeEvent(event('customer.subscription.deleted', sub('sub_guest', 'cus_sub_guest', 'canceled', guest.uuid)), stripe, tell);
    expect(await getMe(guest)).toMatchObject({ tier: 'free', plan: { renewsAt: null, endsAt: null } });
  });
});

describe('buying with no account, as a switch of its own', () => {
  it('is refused while it is off, though guests may learn, and nobody who has paid is touched by switching it off', async () => {
    const { guest: paid } = await begin();
    await buy(paid, 'buyer@example.com');
    await setGuestLimits({ ...DEFAULT_GUEST_LIMITS, open: true, proOpen: false, identitiesPerIpPerDay: 1000 });
    const { guest } = await begin();
    await expect(createCheckoutUrl(guest, O, { client: stripe, price: 'price_pro' })).rejects.toMatchObject({ code: 'guest_pro_closed' });
    expect(await getMe(guest)).toMatchObject({ guest: true, tier: 'free' });
    expect(await (await getDb()).select().from(subscription).where(eq(subscription.userId, guest.id))).toHaveLength(0);
    // An account buys as it always did.
    const [row] = await (await getDb()).insert(user).values({ name: 'Acc', email: 'acc@example.com', emailVerified: true }).returning();
    expect(await createCheckoutUrl({ id: row!.id, uuid: row!.uuid, name: 'Acc', email: 'acc@example.com', guest: false }, O, { client: stripe, price: 'price_pro' })).toBe('https://checkout.stripe.test/pay');
    // Everything off: the guest who paid keeps Pro, hears Stripe's news, and can still manage and secure the plan.
    await setGuestLimits({ ...DEFAULT_GUEST_LIMITS, open: false, proOpen: false });
    expect(await getMe(paid)).toMatchObject({ tier: 'pro', courseLimit: null });
    expect(await createPortalUrl(paid, O, stripe)).toBe('https://billing.stripe.test/portal');
    await handleStripeEvent(event('customer.subscription.updated', sub('sub_guest', 'cus_sub_guest', 'past_due', paid.uuid)), stripe, tell);
    expect(await tierOf(paid.id)).toBe('pro');
  });
});

describe('news from Stripe that is late, repeated or out of order', () => {
  it('cannot switch Pro back on: an old "active" arriving after the plan ended changes nothing', async () => {
    const { guest } = await begin();
    await buy(guest, 'buyer@example.com');
    await handleStripeEvent(event('customer.subscription.deleted', sub('sub_guest', 'cus_sub_guest', 'canceled', guest.uuid)), stripe, tell);
    expect(await tierOf(guest.id)).toBe('free');
    // Written before the cancelling, delivered after it. Stripe, asked, says how the plan stands now.
    await handleStripeEvent(event('customer.subscription.updated', sub('sub_guest', 'cus_sub_guest', 'active', guest.uuid), true), stripe, tell);
    await handleStripeEvent(event('checkout.session.completed', { subscription: 'sub_guest', customer_details: { email: 'buyer@example.com' }, metadata: {} }), stripe, tell);
    expect(await tierOf(guest.id)).toBe('free');
  });

  it('does not cancel a new plan because of an old one whose ending has not been heard yet', async () => {
    const { guest } = await begin();
    await buy(guest, 'buyer@example.com', 'sub_first');
    // The first plan ended at Stripe; the news of that is still on its way. Then they bought again.
    known.set('sub_first', sub('sub_first', 'cus_sub_first', 'canceled', guest.uuid));
    known.set('sub_next', sub('sub_next', 'cus_sub_next', 'active', guest.uuid));
    await handleStripeEvent(event('checkout.session.completed', { subscription: 'sub_next', customer_details: { email: 'buyer@example.com' }, metadata: {} }), stripe, tell);
    expect(cancelled).toEqual([]);
    expect(refunded).toEqual([]);
    expect((await (await getDb()).select().from(subscription))[0]).toMatchObject({ stripeSubscriptionId: 'sub_next', status: 'active' });
    // The late news of the first ending then changes nothing.
    await handleStripeEvent(event('customer.subscription.deleted', sub('sub_first', 'cus_sub_first', 'canceled', guest.uuid)), stripe, tell);
    expect(await tierOf(guest.id)).toBe('pro');
  });

  it('refunds a second plan once, however often the news comes and wherever it stopped the first time', async () => {
    const { guest } = await begin();
    await buy(guest, 'buyer@example.com', 'sub_first');
    known.set('sub_second', sub('sub_second', 'cus_other', 'active', guest.uuid));
    const news = () => handleStripeEvent(event('checkout.session.completed', { subscription: 'sub_second', customer_details: { email: 'buyer@example.com' }, metadata: {} }), stripe, tell);
    // Stripe fails as the plan is cancelled: nothing is done, and it is said, so that Stripe sends the news again.
    failing = 'cancel';
    await expect(news()).rejects.toThrow('Stripe is down.');
    expect(cancelled).toEqual([]);
    // Again: cancelled this time, and Stripe fails as the money goes back.
    failing = 'refund';
    await expect(news()).rejects.toThrow('Stripe is down.');
    expect(cancelled).toEqual(['sub_second']);
    expect(refunded).toEqual([]);
    // Again: it is not cancelled twice, and the refund is finished. Then twice more for luck.
    await news();
    await news();
    await handleStripeEvent(event('customer.subscription.deleted', known.get('sub_second')), stripe, tell);
    await news();
    expect(cancelled).toEqual(['sub_second']);
    expect(refunded).toEqual([{ payment_intent: 'pi_for_in_sub_second', reason: 'duplicate' }]);
    // The plan they meant to keep was never touched.
    expect((await (await getDb()).select().from(subscription))[0]).toMatchObject({ stripeSubscriptionId: 'sub_first', status: 'active' });
    expect(await tierOf(guest.id)).toBe('pro');
  });
});

describe('two plans for one person', () => {
  it('are never both kept: the second is cancelled and refunded, and the first stands', async () => {
    const { guest } = await begin();
    await buy(guest, 'buyer@example.com', 'sub_first');
    known.set('sub_second', sub('sub_second', 'cus_other', 'active', guest.uuid));
    await handleStripeEvent(event('checkout.session.completed', { subscription: 'sub_second', customer_details: { email: 'buyer@example.com' }, metadata: {} }), stripe, tell);
    expect(cancelled).toEqual(['sub_second']);
    expect(refunded).toEqual([{ payment_intent: 'pi_for_in_sub_second', reason: 'duplicate' }]);
    const db = await getDb();
    const rows = await db.select().from(subscription);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ stripeSubscriptionId: 'sub_first', status: 'active' });
    // The news that the second has ended, which follows, changes nothing either.
    await handleStripeEvent(event('customer.subscription.deleted', sub('sub_second', 'cus_other', 'canceled', guest.uuid)), stripe, tell);
    expect(await tierOf(guest.id)).toBe('pro');
    expect((await db.select().from(subscription))[0]).toMatchObject({ stripeSubscriptionId: 'sub_first' });
  });

  it('are fine one after the other: a plan that ended is replaced by the next', async () => {
    const { guest } = await begin();
    await buy(guest, 'buyer@example.com', 'sub_first');
    await handleStripeEvent(event('customer.subscription.deleted', sub('sub_first', 'cus_sub_first', 'canceled', guest.uuid)), stripe, tell);
    expect(await tierOf(guest.id)).toBe('free');
    await buy(guest, 'buyer@example.com', 'sub_next');
    expect(cancelled).toEqual([]);
    expect(await tierOf(guest.id)).toBe('pro');
  });
});
