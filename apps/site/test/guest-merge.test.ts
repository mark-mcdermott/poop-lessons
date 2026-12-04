import { DEFAULT_GUEST_LIMITS, type LessonWriter } from '@pooplessons/lessons';
import type Stripe from 'stripe';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as adminGuests } from '../src/pages/api/admin/guests';
import { POST as keep } from '../src/pages/api/guest/save';
import { getAuth } from '../src/server/auth';
import { createPortalUrl, endPlanOf, handleStripeEvent, tierOf } from '../src/server/billing';
import { createCourse, getLessonView, listCourses } from '../src/server/courses';
import { getDb } from '../src/server/db';
import { course, guestJourney, guestUsage, learner, order, rateLimit, subscription, user, xpEvent } from '../src/server/db/schema';
import { useEmailSender, type EmailMessage } from '../src/server/email';
import { clearIdleGuests, guestConversion, setGuestLimits } from '../src/server/guests';
import { getMe } from '../src/server/learning';
import { adoptPurchase, mergeGuest } from '../src/server/merge';
import { resolveUser, type SignedInUser } from '../src/server/session';
import { useWriter } from '../src/server/writer';

// Joining a guest to an account that already exists: by logging in to it in
// the guest's browser, or by the account's owner asking for a purchase made
// at their address. Against a real Postgres in memory and the real Better
// Auth, with a stand-in for Stripe.

const O = 'http://localhost:4321';
let sent: EmailMessage[] = [];
let cancelled: string[] = [];
let refunded: unknown[] = [];
let renamed: unknown[] = [];
let stripeDown = false;

const stripe = {
  subscriptions: {
    retrieve: async (id: string) => ({ id, latest_invoice: `in_${id}` }),
    cancel: async (id: string) => {
      if (stripeDown) throw new Error('Stripe is down.');
      cancelled.push(id);
    },
    update: async (id: string, asked: unknown) => void renamed.push([id, asked]),
  },
  invoicePayments: { list: async ({ invoice }: { invoice: string }) => ({ data: [{ payment: { payment_intent: `pi_for_${invoice}` } }] }) },
  refunds: { create: async (asked: unknown) => void refunded.push(asked) },
  billingPortal: { sessions: { create: async () => ({ url: 'https://billing.stripe.test/portal' }) } },
} as unknown as Stripe;

const writer: LessonWriter = {
  outline: async ({ topic }) => ({ title: topic, blurb: `All about ${topic}.`, lessons: [{ title: 'One', aim: 'Know one.' }, { title: 'Two', aim: 'Know two.' }] }),
  lesson: async (request) => ({ title: request.outline[request.position]?.title ?? 'Untitled', estMinutes: 3, takeaway: 'Learned.', segments: [{ title: 'Hook', type: 'hook', body: 'A puzzle.', questions: [] }] }),
};

async function authCall(path: string, init: { body?: unknown; cookie?: string } = {}): Promise<Response> {
  const auth = await getAuth();
  return auth.handler(
    new Request(path.startsWith('http') ? path : `${O}/api/auth${path}`, {
      method: init.body === undefined ? 'GET' : 'POST',
      headers: { origin: O, ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...(init.cookie ? { cookie: init.cookie } : {}) },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  );
}

/** A browser's cookies after a response: what it had, with what was set over the top. */
function cookiesAfter(response: Response, had = ''): string {
  const jar = new Map(had.split('; ').filter(Boolean).map((one) => [one.split('=')[0]!, one] as const));
  for (const set of response.headers.getSetCookie()) {
    const pair = set.split(';')[0]!;
    if (/max-age=0/i.test(set)) jar.delete(pair.split('=')[0]!);
    else jar.set(pair.split('=')[0]!, pair);
  }
  return [...jar.values()].join('; ');
}
const who = (cookie: string) => resolveUser(new Request(O, { headers: { cookie } }));
const linkIn = (message: EmailMessage) => /https?:\/\/\S+/.exec(message.text)![0];

async function begin(): Promise<{ cookie: string; guest: SignedInUser }> {
  const began = await authCall('/sign-in/anonymous', { body: {} });
  const cookie = cookiesAfter(began);
  return { cookie, guest: (await who(cookie))! };
}

/** A guest who has learned something: a course under way, and some XP. */
async function learned(): Promise<{ cookie: string; guest: SignedInUser }> {
  const made = await begin();
  const started = await createCourse(made.guest, { topic: 'bread', difficulty: 'beginner' }, 'free', 'here');
  for (let tries = 0; tries < 100 && (await getLessonView(made.guest, started.lessons[0]!.id)).status !== 'ready'; tries += 1) await new Promise((done) => setTimeout(done, 20));
  const db = await getDb();
  await db.insert(learner).values({ userId: made.guest.id, xp: 40, streak: 2, bestStreak: 2, lastActiveDay: '2026-12-04', reviewsDone: 3 });
  await db.insert(xpEvent).values({ userId: made.guest.id, kind: 'lesson', xp: 40 });
  return made;
}

/** An account with a proved address, as its row and as somebody logged in. */
async function account(email: string, proved = true): Promise<SignedInUser> {
  const db = await getDb();
  const [row] = await db.insert(user).values({ name: 'Reader', email, emailVerified: proved }).returning();
  return { id: row!.id, uuid: row!.uuid, name: 'Reader', email, guest: false };
}

/** Puts a plan on somebody, as the webhook would have. */
async function onPro(userId: number, id: string, purchaseEmail: string | null = null): Promise<void> {
  const db = await getDb();
  await db.insert(subscription).values({ userId, stripeCustomerId: `cus_${id}`, stripeSubscriptionId: id, status: 'active', purchaseEmail });
}

const people = async () => (await getDb()).select().from(user);

beforeAll(() => {
  useWriter({ writer, model: 'stand-in' });
  useEmailSender(async (message) => void sent.push(message));
});

beforeEach(async () => {
  const db = await getDb();
  await db.delete(rateLimit);
  await db.delete(guestUsage);
  await setGuestLimits({ ...DEFAULT_GUEST_LIMITS, open: true, identitiesPerIpPerDay: 1000 });
  sent = [];
  cancelled = [];
  refunded = [];
  renamed = [];
  stripeDown = false;
});

afterEach(async () => {
  const db = await getDb();
  await db.delete(order);
  await db.delete(user);
  await db.delete(guestJourney);
});

describe('a guest who logs in to an account they already have', () => {
  it('brings everything they did with them, and the guest is gone', async () => {
    const owner = await account('reader@example.com');
    const db = await getDb();
    await db.insert(learner).values({ userId: owner.id, xp: 100, streak: 5, bestStreak: 9, lastActiveDay: '2026-12-01', reviewsDone: 10 });
    const { cookie, guest } = await learned();
    const [bought] = await db.insert(order).values({ userId: guest.id, items: [], subtotalCents: 0, shippingCents: 0, totalCents: 0, shippingAddress: {} as never, shippingMethod: 'post' }).returning();

    // They ask to keep it under an address that has an account: nothing moves on the strength of that.
    const request = new Request(`${O}/api/guest/save`, { method: 'POST', headers: { origin: O, 'content-type': 'application/json', cookie }, body: JSON.stringify({ email: 'reader@example.com' }) });
    await keep({ request, url: new URL(request.url), params: {} } as never);
    expect(await listCourses(owner)).toHaveLength(0);
    expect(await people()).toHaveLength(2);

    // The owner opens the link in the guest's browser: that is logging in, and it joins them.
    const opened = await authCall(linkIn(sent[0]!), { cookie });
    const now = (await who(cookiesAfter(opened, cookie)))!;
    expect(now).toMatchObject({ id: owner.id, email: 'reader@example.com', guest: false });
    expect((await listCourses(now)).map((one) => one.title)).toEqual(['bread']);
    const [totals] = await db.select().from(learner).where(eq(learner.userId, owner.id));
    // The XP and reviews add up; the streak is whichever was going most lately; the best is the best of both.
    expect(totals).toMatchObject({ xp: 140, reviewsDone: 13, streak: 2, bestStreak: 9, lastActiveDay: '2026-12-04' });
    expect(await db.select().from(xpEvent).where(eq(xpEvent.userId, owner.id))).toHaveLength(1);
    expect((await db.select().from(order).where(eq(order.id, bought!.id)))[0]).toMatchObject({ userId: owner.id });
    expect((await people()).map((one) => one.email)).toEqual(['reader@example.com']);
    expect(await guestConversion()).toMatchObject({ guests: 1, registered: 1 });
  });

  it('is joined when they log in with a password too, and a guest who learned nothing just goes', async () => {
    const auth = await getAuth();
    await auth.api.signUpEmail({ body: { name: 'Pat', email: 'pat@example.com', password: 'correct horse battery' } });
    const db = await getDb();
    await db.update(user).set({ emailVerified: true }).where(eq(user.email, 'pat@example.com'));
    const { cookie, guest } = await learned();
    const inNow = await authCall('/sign-in/email', { body: { email: 'pat@example.com', password: 'correct horse battery' }, cookie });
    expect(inNow.status).toBe(200);
    const now = (await who(cookiesAfter(inNow, cookie)))!;
    expect(now.email).toBe('pat@example.com');
    expect(await listCourses(now)).toHaveLength(1);
    expect(await db.select().from(user).where(eq(user.id, guest.id))).toHaveLength(0);
  });
});

describe('what is never joined', () => {
  it('is an account to an account, a guest to a guest, or anybody to an address nobody proved', async () => {
    const one = await account('one@example.com');
    const two = await account('two@example.com');
    const unproved = await account('maybe@example.com', false);
    const { guest } = await learned();
    const { guest: other } = await begin();
    expect(await mergeGuest(one.id, two.id, stripe)).toBe('nothing');
    expect(await mergeGuest(guest.id, other.id, stripe)).toBe('nothing');
    expect(await mergeGuest(guest.id, unproved.id, stripe)).toBe('nothing');
    expect(await mergeGuest(guest.id, guest.id, stripe)).toBe('nothing');
    expect(await listCourses(guest)).toHaveLength(1);
    expect(await people()).toHaveLength(5);
  });
});

describe('a guest with Pro joining an account', () => {
  it('that has no plan takes Pro with them, and the account can manage it', async () => {
    const owner = await account('reader@example.com');
    const db = await getDb();
    // The account once began a checkout and left: it has a customer of its own and no plan.
    await db.insert(subscription).values({ userId: owner.id, stripeCustomerId: 'cus_old' });
    const { guest } = await learned();
    await onPro(guest.id, 'sub_guest', 'reader@example.com');
    expect(await mergeGuest(guest.id, owner.id, stripe)).toBe('merged');
    expect(await tierOf(owner.id)).toBe('pro');
    const rows = await db.select().from(subscription);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: owner.id, stripeCustomerId: 'cus_sub_guest', stripeSubscriptionId: 'sub_guest', status: 'active', purchaseEmail: null });
    expect(cancelled).toEqual([]);
    expect(renamed).toEqual([['sub_guest', { metadata: { user: owner.uuid } }]]);
    expect(await createPortalUrl(owner, O, stripe)).toBe('https://billing.stripe.test/portal');
    expect(await people()).toHaveLength(1);
    // Stripe's later news of that plan finds the account, by its customer.
    await handleStripeEvent({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_guest', customer: 'cus_sub_guest', status: 'canceled', metadata: { user: guest.uuid }, items: { data: [] } } } } as unknown as Stripe.Event, stripe);
    expect(await tierOf(owner.id)).toBe('free');
  });

  it('that has Pro already keeps the account\'s plan: the guest\'s is cancelled and refunded', async () => {
    const owner = await account('reader@example.com');
    await onPro(owner.id, 'sub_owner');
    const { guest } = await learned();
    await onPro(guest.id, 'sub_guest');
    expect(await mergeGuest(guest.id, owner.id, stripe)).toBe('merged');
    expect(cancelled).toEqual(['sub_guest']);
    expect(refunded).toEqual([{ payment_intent: 'pi_for_in_sub_guest' }]);
    const rows = await (await getDb()).select().from(subscription);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: owner.id, stripeSubscriptionId: 'sub_owner', status: 'active' });
    expect(await listCourses(owner)).toHaveLength(1);
    expect(await people()).toHaveLength(1);
  });

  it('whose second plan Stripe would not cancel keeps it on record: the guest stays, with the plan and nothing else, and is never cleared out', async () => {
    const owner = await account('reader@example.com');
    await onPro(owner.id, 'sub_owner');
    const { guest } = await learned();
    await onPro(guest.id, 'sub_guest');
    stripeDown = true;
    expect(await mergeGuest(guest.id, owner.id, stripe)).toBe('merged');
    expect(await listCourses(owner)).toHaveLength(1);
    const db = await getDb();
    expect(await db.select().from(course).where(eq(course.userId, guest.id))).toHaveLength(0);
    expect((await db.select().from(subscription).where(eq(subscription.userId, guest.id)))[0]).toMatchObject({ stripeSubscriptionId: 'sub_guest' });
    expect(await clearIdleGuests(new Date('2030-01-01T00:00:00Z'))).toBe(0);
  });
});

describe('a Pro bought with no account, at an address that has one', () => {
  it('waits for the account\'s owner to ask for it, and is theirs when they do', async () => {
    const owner = await account('reader@example.com');
    const { guest } = await learned();
    await onPro(guest.id, 'sub_guest', 'reader@example.com');
    // Nothing happened by itself.
    expect(await tierOf(owner.id)).toBe('free');
    expect(await getMe(owner)).toMatchObject({ tier: 'free', proWaiting: true });
    await adoptPurchase(owner, stripe);
    expect(await getMe(owner)).toMatchObject({ tier: 'pro', proWaiting: false });
    expect(await listCourses(owner)).toHaveLength(1);
    expect(await people()).toHaveLength(1);
    await expect(adoptPurchase(owner, stripe)).rejects.toMatchObject({ code: 'nothing_waiting' });
  });

  it('is not for anybody else, or for an account whose address was never proved, or for a guest', async () => {
    const stranger = await account('stranger@example.com');
    const unproved = await account('reader@example.com', false);
    const { guest } = await begin();
    await onPro(guest.id, 'sub_guest', 'reader@example.com');
    const { guest: other } = await begin();
    for (const asker of [stranger, unproved, other, guest]) await expect(adoptPurchase(asker, stripe)).rejects.toMatchObject({ code: 'nothing_waiting' });
    expect(await getMe(unproved)).toMatchObject({ proWaiting: false });
    expect(await tierOf(guest.id)).toBe('pro');
    expect(await people()).toHaveLength(4);
  });
});

describe('deleting an account', () => {
  const logIn = async (email: string) => {
    sent = [];
    await authCall('/sign-in/magic-link', { body: { email, callbackURL: '/dashboard/' } });
    return cookiesAfter(await authCall(linkIn(sent[0]!)));
  };

  it('made by a link, with no password, is done on the strength of having just logged in', async () => {
    const cookie = await logIn('nopass@example.com');
    expect(await getMe((await who(cookie))!)).toMatchObject({ hasPassword: false });
    const gone = await authCall('/delete-user', { body: {}, cookie });
    expect(gone.status).toBe(200);
    expect(await people()).toHaveLength(0);
  });

  it('on Pro is refused while the plan cannot be cancelled, so nobody pays for an account that is gone', async () => {
    const cookie = await logIn('pro@example.com');
    const me = (await who(cookie))!;
    await onPro(me.id, 'sub_live');
    // No Stripe is set up in the tests, so the plan cannot be ended.
    const refused = await authCall('/delete-user', { body: {}, cookie });
    expect(refused.status).toBe(400);
    expect(await refused.json()).toMatchObject({ code: 'PLAN_NOT_CANCELLED' });
    expect(await people()).toHaveLength(1);
    // With Stripe there, the plan is ended and marked so.
    await endPlanOf(me.id, stripe);
    expect(cancelled).toEqual(['sub_live']);
    expect(await tierOf(me.id)).toBe('free');
    expect((await authCall('/delete-user', { body: {}, cookie })).status).toBe(200);
    expect(await people()).toHaveLength(0);
  });
});

describe('the page that sets the limits', () => {
  const asked = (cookie: string) => adminGuests({ request: new Request(`${O}/api/admin/guests`, { headers: { cookie } }), url: new URL(`${O}/api/admin/guests`), params: {} } as never);
  const logIn = async (email: string) => {
    sent = [];
    await authCall('/sign-in/magic-link', { body: { email, callbackURL: '/dashboard/' } });
    return cookiesAfter(await authCall(linkIn(sent[0]!)));
  };

  it('is not there for somebody logged in who does not run the site, or for a guest', async () => {
    expect((await asked(await logIn('reader@example.com'))).status).toBe(404);
    expect((await asked((await begin()).cookie)).status).toBe(404);
  });

  it('tells whoever runs the site how many guests went on to an account and to Pro', async () => {
    const cookie = await logIn('boss@example.com');
    await learned();
    const answer = (await (await asked(cookie)).json()) as { conversion: unknown };
    expect(answer.conversion).toMatchObject({ guests: 1, registered: 0, pro: 0, registeredRate: 0, proRate: 0 });
  });
});
