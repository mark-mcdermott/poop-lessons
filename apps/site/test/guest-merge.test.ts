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
import { course, guestJourney, guestOffer, guestUsage, learner, order, rateLimit, subscription, user, xpEvent } from '../src/server/db/schema';
import { useEmailSender, type EmailMessage } from '../src/server/email';
import { clearIdleGuests, guestConversion, setGuestLimits } from '../src/server/guests';
import { getMe } from '../src/server/learning';
import { POST as answer } from '../src/pages/api/guest/offer';
import { POST as supportMove } from '../src/pages/api/admin/purchase';
import { answerOffer, moveForSupport, noteGuestLoggedIn, offerFor } from '../src/server/merge';
import { resolveUser, type SignedInUser } from '../src/server/session';
import { useWriter } from '../src/server/writer';

// Joining a guest to an account that already exists: by logging in to it in
// the guest's browser, or by the account's owner asking for a purchase made
// at their address. Against a real Postgres in memory and the real Better
// Auth, with a stand-in for Stripe.

const O = 'http://localhost:4321';
let sent: EmailMessage[] = [];
let cancelled: string[] = [];
let refunded: { payment_intent: string }[] = [];
let renamed: unknown[] = [];
let stripeDown = false;

const stripe = {
  subscriptions: {
    retrieve: async (id: string) => ({ id, status: cancelled.includes(id) ? 'canceled' : 'active', latest_invoice: `in_${id}`, metadata: {} }),
    cancel: async (id: string) => {
      if (stripeDown) throw new Error('Stripe is down.');
      cancelled.push(id);
      return { id, status: 'canceled', latest_invoice: `in_${id}`, metadata: {} };
    },
    update: async (id: string, asked: unknown) => void renamed.push([id, asked]),
  },
  invoicePayments: { list: async ({ invoice }: { invoice: string }) => ({ data: [{ payment: { payment_intent: `pi_for_${invoice}` } }] }) },
  refunds: {
    list: async ({ payment_intent }: { payment_intent: string }) => ({ data: refunded.filter((one) => one.payment_intent === payment_intent) }),
    create: async (asked: { payment_intent: string }) => void refunded.push(asked),
  },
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
  await setGuestLimits({ ...DEFAULT_GUEST_LIMITS, open: true, proOpen: true, identitiesPerIpPerDay: 1000 });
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

/** The guest asks to keep their progress under an address that has an account, and its owner opens the link in the guest's browser. */
async function logInFromGuestBrowser(cookie: string, email: string): Promise<string> {
  sent = [];
  const request = new Request(`${O}/api/guest/save`, { method: 'POST', headers: { origin: O, 'content-type': 'application/json', cookie }, body: JSON.stringify({ email }) });
  await keep({ request, url: new URL(request.url), params: {} } as never);
  return cookiesAfter(await authCall(linkIn(sent[0]!), { cookie }), cookie);
}

const say = (cookie: string, what: string) => {
  const request = new Request(`${O}/api/guest/offer`, { method: 'POST', headers: { origin: O, 'content-type': 'application/json', cookie }, body: JSON.stringify({ answer: what }) });
  return Promise.resolve(answer({ request, url: new URL(request.url), params: {} } as never));
};

describe('a guest who logs in to an account they already have', () => {
  it('is logged in and nothing moves: they are asked, and saying yes brings what was learned and nothing else', async () => {
    const owner = await account('reader@example.com');
    const db = await getDb();
    await db.insert(learner).values({ userId: owner.id, xp: 100, streak: 5, bestStreak: 9, lastActiveDay: '2026-12-01', reviewsDone: 10 });
    const { cookie, guest } = await learned();

    const now = await logInFromGuestBrowser(cookie, 'reader@example.com');
    expect(await who(now)).toMatchObject({ id: owner.id, email: 'reader@example.com', guest: false });
    // Logged in, and that is all: the course is still the guest's, and the owner is asked.
    expect(await listCourses(owner)).toHaveLength(0);
    expect(await people()).toHaveLength(2);
    expect((await getMe(owner)).guestOffer).toEqual({ learning: { courses: 1, lessons: 0, xp: 40 }, pro: false, second: false, orders: 0 });

    expect((await say(now, 'learning')).status).toBe(200);
    expect((await listCourses(owner)).map((one) => one.title)).toEqual(['bread']);
    const [totals] = await db.select().from(learner).where(eq(learner.userId, owner.id));
    // The XP and reviews add up; the streak is whichever was going most lately; the best is the best of both.
    expect(totals).toMatchObject({ xp: 140, reviewsDone: 13, streak: 2, bestStreak: 9, lastActiveDay: '2026-12-04' });
    expect(await db.select().from(xpEvent).where(eq(xpEvent.userId, owner.id))).toHaveLength(1);
    expect((await people()).map((one) => one.email)).toEqual(['reader@example.com']);
    expect((await getMe(owner)).guestOffer).toBeNull();
    expect(await guestConversion()).toMatchObject({ guests: 1, registered: 1 });
    // Asked and answered: there is nothing to say yes to twice.
    expect((await say(now, 'learning')).status).toBe(404);
    expect(guest.id).not.toBe(owner.id);
  });

  it('who says "just log me in" keeps their account as it was, and is not asked again', async () => {
    const owner = await account('reader@example.com');
    const { cookie, guest } = await learned();
    const now = await logInFromGuestBrowser(cookie, 'reader@example.com');
    expect((await say(now, 'decline')).status).toBe(200);
    expect(await listCourses(owner)).toHaveLength(0);
    expect((await getMe(owner)).guestOffer).toBeNull();
    // What was learned on that device is left where it was, for the clearing-out of idle guests to deal with.
    expect(await (await getDb()).select().from(course).where(eq(course.userId, guest.id))).toHaveLength(1);
  });

  it('is asked the same when they log in with a password, and a guest who did nothing just goes', async () => {
    const auth = await getAuth();
    await auth.api.signUpEmail({ body: { name: 'Pat', email: 'pat@example.com', password: 'correct horse battery' } });
    const db = await getDb();
    await db.update(user).set({ emailVerified: true }).where(eq(user.email, 'pat@example.com'));
    const { cookie } = await learned();
    const inNow = await authCall('/sign-in/email', { body: { email: 'pat@example.com', password: 'correct horse battery' }, cookie });
    const pat = (await who(cookiesAfter(inNow, cookie)))!;
    expect(await listCourses(pat)).toHaveLength(0);
    expect((await getMe(pat)).guestOffer).toMatchObject({ learning: { courses: 1 } });
    // Another device, a guest who never did anything: logging in leaves nothing to ask, and no guest behind.
    await db.delete(guestOffer);
    const { cookie: idle, guest: nobody } = await begin();
    await authCall('/sign-in/email', { body: { email: 'pat@example.com', password: 'correct horse battery' }, cookie: idle });
    expect((await getMe(pat)).guestOffer).toBeNull();
    expect(await db.select().from(user).where(eq(user.id, nobody.id))).toHaveLength(0);
  });
});

describe('who may be asked, and who may answer', () => {
  it('is only an account with a proved address, about a real guest, and only the account that logged in', async () => {
    const one = await account('one@example.com');
    const two = await account('two@example.com');
    const unproved = await account('maybe@example.com', false);
    const { guest } = await learned();
    const { guest: other } = await begin();
    await noteGuestLoggedIn(one.id, two.id);
    await noteGuestLoggedIn(guest.id, other.id);
    await noteGuestLoggedIn(guest.id, unproved.id);
    await noteGuestLoggedIn(guest.id, guest.id);
    expect(await (await getDb()).select().from(guestOffer)).toHaveLength(0);
    // The owner of `one` logged in from the guest's browser. Nobody else can answer for it.
    await noteGuestLoggedIn(guest.id, one.id);
    for (const asker of [two, unproved, other, guest]) await expect(answerOffer(asker, 'learning', stripe)).rejects.toMatchObject({ code: 'nothing_waiting' });
    expect(await listCourses(guest)).toHaveLength(1);
    expect(await people()).toHaveLength(5);
  });
});

describe('what was bought as a guest', () => {
  it('does not come with the learning: Pro and orders stay where they were bought until they are asked for by name', async () => {
    const owner = await account('reader@example.com');
    const db = await getDb();
    const { guest } = await learned();
    await onPro(guest.id, 'sub_guest', 'reader@example.com');
    const [bought] = await db.insert(order).values({ userId: guest.id, items: [], subtotalCents: 0, shippingCents: 0, totalCents: 0, shippingAddress: {} as never, shippingMethod: 'post' }).returning();
    await noteGuestLoggedIn(guest.id, owner.id);
    expect(await offerFor(owner.id)).toEqual({ learning: { courses: 1, lessons: 0, xp: 40 }, pro: true, second: false, orders: 1 });

    await answerOffer(owner, 'learning', stripe);
    expect(await listCourses(owner)).toHaveLength(1);
    expect(await tierOf(owner.id)).toBe('free');
    expect(await tierOf(guest.id)).toBe('pro');
    expect((await db.select().from(order).where(eq(order.id, bought!.id)))[0]).toMatchObject({ userId: guest.id });
    // The guest is kept, because the purchases are on them, and is never cleared out. The owner can still decide.
    expect(await people()).toHaveLength(2);
    expect(await clearIdleGuests(new Date('2030-01-01T00:00:00Z'))).toBe(0);
    expect(await offerFor(owner.id)).toEqual({ learning: null, pro: true, second: false, orders: 1 });

    await answerOffer(owner, 'purchases', stripe);
    expect(await tierOf(owner.id)).toBe('pro');
    expect((await db.select().from(order).where(eq(order.id, bought!.id)))[0]).toMatchObject({ userId: owner.id });
    const rows = await db.select().from(subscription);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: owner.id, stripeCustomerId: 'cus_sub_guest', stripeSubscriptionId: 'sub_guest', status: 'active', purchaseEmail: null });
    expect(cancelled).toEqual([]);
    expect(renamed).toEqual([['sub_guest', { metadata: { user: owner.uuid } }]]);
    expect(await createPortalUrl(owner, O, stripe)).toBe('https://billing.stripe.test/portal');
    expect(await people()).toHaveLength(1);
    expect(await offerFor(owner.id)).toBeNull();
    // Stripe's later news of that plan finds the account, by its customer.
    await handleStripeEvent({ type: 'customer.subscription.deleted', data: { object: { id: 'sub_guest' } } } as unknown as Stripe.Event, { ...stripe, subscriptions: { retrieve: async () => ({ id: 'sub_guest', customer: 'cus_sub_guest', status: 'canceled', metadata: {}, items: { data: [] } }) } } as unknown as Stripe);
    expect(await tierOf(owner.id)).toBe('free');
  });

  it('is never theirs for having the same address: an account whose address matches a purchase is offered nothing', async () => {
    const owner = await account('reader@example.com');
    const { guest } = await learned();
    await onPro(guest.id, 'sub_guest', 'reader@example.com');
    // The owner logs in somewhere else. Their address is the one given at the checkout, and that is all they have.
    expect((await getMe(owner)).guestOffer).toBeNull();
    for (const what of ['purchases', 'learning', 'cancel'] as const) await expect(answerOffer(owner, what, stripe)).rejects.toMatchObject({ code: 'nothing_waiting' });
    expect(await tierOf(owner.id)).toBe('free');
    expect(await tierOf(guest.id)).toBe('pro');
  });

  it('as a second plan, is cancelled and refunded when the owner asks, and the account\'s own plan stands', async () => {
    const owner = await account('reader@example.com');
    await onPro(owner.id, 'sub_owner');
    const { guest } = await learned();
    await onPro(guest.id, 'sub_guest');
    await noteGuestLoggedIn(guest.id, owner.id);
    expect(await offerFor(owner.id)).toMatchObject({ pro: true, second: true });
    // Nothing happens to either plan until they say so.
    expect(cancelled).toEqual([]);
    await answerOffer(owner, 'purchases', stripe);
    expect(cancelled).toEqual(['sub_guest']);
    expect(refunded).toEqual([{ payment_intent: 'pi_for_in_sub_guest', reason: 'duplicate' }]);
    const rows = await (await getDb()).select().from(subscription);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ userId: owner.id, stripeSubscriptionId: 'sub_owner', status: 'active' });
  });

  it('is left exactly as it was when Stripe cannot be reached, and asking again finishes it without a second refund', async () => {
    const owner = await account('reader@example.com');
    await onPro(owner.id, 'sub_owner');
    const { guest } = await begin();
    await onPro(guest.id, 'sub_guest');
    await noteGuestLoggedIn(guest.id, owner.id);
    stripeDown = true;
    await expect(answerOffer(owner, 'purchases', stripe)).rejects.toMatchObject({ code: 'plan_not_cancelled' });
    const db = await getDb();
    expect((await db.select().from(subscription).where(eq(subscription.userId, guest.id)))[0]).toMatchObject({ stripeSubscriptionId: 'sub_guest', status: 'active' });
    expect(await offerFor(owner.id)).toMatchObject({ pro: true, second: true });
    stripeDown = false;
    await answerOffer(owner, 'purchases', stripe);
    expect(cancelled).toEqual(['sub_guest']);
    expect(refunded).toHaveLength(1);
    expect(await db.select().from(subscription)).toHaveLength(1);
    expect(await people()).toHaveLength(1);
  });

  it('can be cancelled where it is, by the owner who logged in from that browser, without taking it', async () => {
    const owner = await account('reader@example.com');
    const { guest } = await begin();
    await onPro(guest.id, 'sub_guest');
    await noteGuestLoggedIn(guest.id, owner.id);
    await answerOffer(owner, 'cancel', stripe);
    expect(cancelled).toEqual(['sub_guest']);
    expect(refunded).toEqual([]);
    expect(await tierOf(owner.id)).toBe('free');
    expect(await tierOf(guest.id)).toBe('free');
    expect(await offerFor(owner.id)).toBeNull();
  });
});

describe('a buyer who lost the browser they bought in', () => {
  const ask = (cookie: string, body: unknown) => {
    const request = new Request(`${O}/api/admin/purchase`, { method: 'POST', headers: { origin: O, 'content-type': 'application/json', cookie }, body: JSON.stringify(body) });
    return Promise.resolve(supportMove({ request, url: new URL(request.url), params: {} } as never));
  };
  const logIn = async (email: string) => {
    sent = [];
    await authCall('/sign-in/magic-link', { body: { email, callbackURL: '/dashboard/' } });
    return cookiesAfter(await authCall(linkIn(sent[0]!)));
  };

  it('is helped by whoever runs the site, and by nobody else', async () => {
    const buyer = await account('buyer@example.com');
    const { guest } = await learned();
    await onPro(guest.id, 'sub_guest', 'typo@example.com');
    const body = { purchaseEmail: 'typo@example.com', accountEmail: 'buyer@example.com' };
    expect((await ask(await logIn('reader@example.com'), body)).status).toBe(404);
    expect((await ask((await begin()).cookie, body)).status).toBe(404);
    expect(await tierOf(buyer.id)).toBe('free');
    await moveForSupport('typo@example.com', 'buyer@example.com', stripe);
    expect(await tierOf(buyer.id)).toBe('pro');
    expect(await listCourses(buyer)).toHaveLength(1);
    await expect(moveForSupport('typo@example.com', 'buyer@example.com', stripe)).rejects.toMatchObject({ code: 'not_found' });
    await expect(moveForSupport('nobody@example.com', 'buyer@example.com', stripe)).rejects.toMatchObject({ code: 'not_found' });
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
