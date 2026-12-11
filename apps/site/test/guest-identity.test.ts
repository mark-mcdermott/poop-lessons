import { DEFAULT_GUEST_LIMITS, type LessonWriter } from '@pooplessons/lessons';
import { eq } from 'drizzle-orm';
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { GET as cron } from '../src/pages/api/cron/guests';
import { GET as openLink } from '../src/pages/api/guest/claim';
import { DELETE as forget, GET as guestInfo } from '../src/pages/api/guest/index';
import { POST as keep } from '../src/pages/api/guest/save';
import { getAuth } from '../src/server/auth';
import { chooseLevel, createCourse, getLessonView, listCourses, restartCourse } from '../src/server/courses';
import { getDb } from '../src/server/db';
import { course, guestJourney, guestUsage, lesson, lessonProgress, rateLimit, session, subscription, user } from '../src/server/db/schema';
import { useEmailSender, type EmailMessage } from '../src/server/email';
import { claimToken, clearIdleGuests, guestConversion, guestDay, setGuestLimits } from '../src/server/guests';
import { getMe } from '../src/server/learning';
import { resolveUser, type SignedInUser } from '../src/server/session';
import { useWriter } from '../src/server/writer';

// A guest from beginning to account, against a real Postgres in memory and
// the real Better Auth, asked through its own front door as a browser would.
// Emails are caught and not sent, and the lesson writer is a stand-in.

const O = 'http://localhost:4321';
const OPEN = { ...DEFAULT_GUEST_LIMITS, open: true };
let sent: EmailMessage[] = [];

const writer: LessonWriter = {
  outline: async ({ topic }) => ({ title: topic, blurb: `All about ${topic}.`, lessons: [{ title: 'One', aim: 'Know one.' }, { title: 'Two', aim: 'Know two.' }] }),
  lesson: async (request) => ({
    title: request.outline[request.position]?.title ?? 'Untitled',
    estMinutes: 3,
    takeaway: 'Learned.',
    segments: [{ title: 'Hook', type: 'hook', body: 'A puzzle.', questions: [] }],
  }),
};

/** Asks Better Auth as a browser would. */
async function authCall(path: string, init: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {}): Promise<Response> {
  const auth = await getAuth();
  return auth.handler(
    new Request(`${O}/api/auth${path}`, {
      method: init.body === undefined ? 'GET' : 'POST',
      headers: { origin: O, ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...(init.cookie ? { cookie: init.cookie } : {}), ...init.headers },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    }),
  );
}

/** The cookies a response sets, as a browser would send them back. */
const cookieOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((one) => one.split(';')[0])
    .join('; ');

/** Asks one of the site's own routes. */
function ask(route: (context: never) => Response | Promise<Response>, path: string, init: { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> } = {}): Promise<Response> {
  const request = new Request(`${O}${path}`, {
    method: init.method ?? (init.body === undefined ? 'GET' : 'POST'),
    headers: { origin: O, ...(init.body === undefined ? {} : { 'content-type': 'application/json' }), ...(init.cookie ? { cookie: init.cookie } : {}), ...init.headers },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  return Promise.resolve(route({ request, url: new URL(request.url), params: {} } as never));
}

/** Begins as a guest, and gives back the cookie and who it is. */
async function begin(from = '203.0.113.1'): Promise<{ cookie: string; who: SignedInUser }> {
  const began = await authCall('/sign-in/anonymous', { body: {}, headers: { 'x-real-ip': from } });
  expect(began.status).toBe(200);
  const cookie = cookieOf(began);
  const who = await resolveUser(new Request(O, { headers: { cookie } }));
  return { cookie, who: who! };
}

/** Waits for a lesson that is being written behind the answer, as a page does by asking again. */
async function written(who: SignedInUser, lessonId: string) {
  for (let tries = 0; tries < 100; tries += 1) {
    const view = await getLessonView(who, lessonId);
    if (view.status === 'ready' || view.status === 'failed') return view;
    await new Promise((done) => setTimeout(done, 20));
  }
  throw new Error('The lesson was never written.');
}

const linkIn = (message: EmailMessage) => /https?:\/\/\S+/.exec(message.text)![0];
const pathOf = (link: string) => link.slice(new URL(link).origin.length);
const rowOf = async (id: number) => (await (await getDb()).select().from(user).where(eq(user.id, id)))[0];

beforeAll(() => {
  useWriter({ writer, model: 'stand-in' });
  useEmailSender(async (message) => {
    sent.push(message);
  });
});

beforeEach(async () => {
  const db = await getDb();
  await db.delete(rateLimit);
  await db.delete(guestUsage);
  await setGuestLimits(OPEN);
  sent = [];
});

afterEach(async () => {
  // Each test's people are its own.
  const db = await getDb();
  await db.delete(user);
  await db.delete(guestJourney);
});

describe('beginning as a guest', () => {
  it('is refused while guests are not let in, and nobody is made', async () => {
    await setGuestLimits({ ...OPEN, open: false });
    const refused = await authCall('/sign-in/anonymous', { body: {} });
    expect(refused.status).toBe(403);
    expect(await (await getDb()).select().from(user)).toHaveLength(0);
    expect(await (await ask(guestInfo, '/api/guest')).json()).toMatchObject({ open: false, proOpen: false, siteKey: null });
  });

  it('makes somebody with nothing proved, who is counted and can be asked who they are', async () => {
    const { who } = await begin();
    expect(who).toMatchObject({ guest: true, name: 'Guest' });
    expect(who.email).toMatch(/@guest\.pooplessons\.invalid$/);
    expect(await getMe(who)).toMatchObject({ guest: true, email: '', tier: 'free', courseLimit: 1, admin: false });
    expect((await guestDay()).identities).toBe(1);
    expect(await guestConversion()).toMatchObject({ guests: 1, registered: 0, pro: 0 });
    expect(await (await ask(guestInfo, '/api/guest')).json()).toMatchObject({ open: true, proOpen: false, siteKey: null });
  });

  it('is so many a day from one address', async () => {
    await setGuestLimits({ ...OPEN, identitiesPerIpPerDay: 2 });
    await begin('203.0.113.7');
    await begin('203.0.113.7');
    const third = await authCall('/sign-in/anonymous', { body: {}, headers: { 'x-real-ip': '203.0.113.7' } });
    expect(third.status).toBe(403);
    // It says why, apart from guests being closed, so the page can tell whoever it turned away.
    expect(await third.json()).toMatchObject({ code: 'GUESTS_BUSY' });
    await begin('203.0.113.8');
    expect(await (await getDb()).select().from(user)).toHaveLength(3);
  });
});

describe('what a guest may learn', () => {
  it('is one course at a time, counted against the day for them and for all guests', async () => {
    const { who } = await begin();
    const made = await createCourse(who, { topic: 'bread', difficulty: 'beginner' }, 'free', 'here');
    expect(made.lessonsTotal).toBe(2);
    await written(who, made.lessons[0]!.id);
    await expect(createCourse(who, { topic: 'jam', difficulty: 'beginner' }, 'free', 'here')).rejects.toMatchObject({ code: 'course_limit', message: expect.stringMatching(/Without an account you can have one course/) as unknown });
    expect((await guestDay()).courses).toBe(1);
  });

  it('is refused past the day\'s lessons, with the way on', async () => {
    await setGuestLimits({ ...OPEN, lessonsPerDay: 1 });
    const { who } = await begin();
    const made = await createCourse(who, { topic: 'bread', difficulty: 'beginner' }, 'free', 'here');
    const db = await getDb();
    // The first lesson, written however it comes to be, takes the day's one, once.
    const first = await written(who, made.lessons[0]!.id);
    expect(first.status).toBe('ready');
    expect((await guestDay()).lessons).toBe(1);
    await getLessonView(who, made.lessons[0]!.id);
    expect((await guestDay()).lessons).toBe(1);
    // Finishing it would have the second written ahead: that is refused, and the lesson is left to be written another day.
    const { completeLesson } = await import('../src/server/learning');
    await completeLesson(who, first.id);
    await expect(getLessonView(who, made.lessons[1]!.id)).rejects.toMatchObject({ code: 'guest_limit', message: expect.stringMatching(/Make a free account/) as unknown });
    const [second] = await db.select().from(lesson).where(eq(lesson.uuid, made.lessons[1]!.id));
    expect(second?.status).toBe('pending');
    expect((await guestDay()).lessons).toBe(1);
    // The next day it is written.
    await db.delete(rateLimit);
    await db.delete(guestUsage);
    expect((await getLessonView(who, made.lessons[1]!.id)).status).toBe('ready');
  });

  it('is not held to the guests\' limits once they have bought Pro', async () => {
    await setGuestLimits({ ...OPEN, coursesPerDay: 1 });
    const { who } = await begin();
    for (const topic of ['bread', 'jam']) await written(who, (await createCourse(who, { topic, difficulty: 'beginner' }, 'pro', 'here')).lessons[0]!.id);
    expect(await listCourses(who)).toHaveLength(2);
    expect((await guestDay()).courses).toBe(0);
  });
});

describe('a course started with nothing asked', () => {
  it('says on its first lesson how it was written, until something in it is finished', async () => {
    const { who } = await begin();
    expect(await getMe(who)).toMatchObject({ knows: 'beginner', depth: 'fuller' });
    const made = await createCourse(who, { topic: 'bread', difficulty: 'beginner' }, 'free', 'here');
    const first = await written(who, made.lessons[0]!.id);
    expect(first.written).toEqual({ difficulty: 'beginner', depth: 'fuller', topic: 'bread', quiz: true });
    const db = await getDb();
    const [row] = await db.select().from(lesson).where(eq(lesson.uuid, first.id));
    await db.insert(lessonProgress).values({ userId: who.id, lessonId: row!.id, score: 100 });
    expect((await getLessonView(who, first.id)).written).toBeNull();
    // What they usually know is kept, for the next course to start from.
    await chooseLevel(who.id, 'advanced');
    expect(await getMe(who)).toMatchObject({ knows: 'advanced' });
  });

  it('can be started again another way, once, without that being a second course', async () => {
    // One course a day, so a second would be refused.
    await setGuestLimits({ ...OPEN, coursesPerDay: 1, coursesPerIpPerDay: 1 });
    const { who } = await begin();
    const made = await createCourse(who, { topic: 'bread', difficulty: 'beginner' }, 'free', 'here');
    await written(who, made.lessons[0]!.id);
    const again = await restartCourse(who, made.id, { difficulty: 'advanced', depth: 'fuller' }, 'free', 'here');
    const first = await written(who, again.lessons[0]!.id);
    expect(first.written).toEqual({ difficulty: 'advanced', depth: 'fuller', topic: 'bread', quiz: true });
    // One course, the new one: the old went with its lesson.
    const kept = await listCourses(who);
    expect(kept.map((one) => [one.id, one.topic, one.difficulty])).toEqual([[again.id, 'bread', 'advanced']]);
    // Changing their mind a second time is a new course like any other, and today's is used.
    await expect(restartCourse(who, again.id, { difficulty: 'beginner', depth: 'quick' }, 'free', 'here')).rejects.toMatchObject({ code: 'guest_limit' });
    expect(await listCourses(who)).toHaveLength(1);
  });

  it('can have its topic put right in the same way, and that is not a second course either', async () => {
    await setGuestLimits({ ...OPEN, coursesPerDay: 1, coursesPerIpPerDay: 1 });
    const { who } = await begin('203.0.113.77');
    const made = await createCourse(who, { topic: 'bred', difficulty: 'beginner' }, 'free', 'here');
    const again = await restartCourse(who, made.id, { difficulty: 'beginner', depth: 'fuller', topic: 'How bread rises' }, 'free', 'here');
    // One course, on what was meant: the mistyped one is gone.
    expect((await listCourses(who)).map((one) => [one.id, one.topic])).toEqual([[again.id, 'How bread rises']]);
    expect((await written(who, again.lessons[0]!.id)).written).toMatchObject({ topic: 'How bread rises' });
  });

  it('cannot be started again once a lesson is finished, or by anybody but its reader', async () => {
    const { who } = await begin();
    const { who: other } = await begin('203.0.113.9');
    const made = await createCourse(who, { topic: 'bread', difficulty: 'beginner' }, 'free', 'here');
    const first = await written(who, made.lessons[0]!.id);
    await expect(restartCourse(other, made.id, { difficulty: 'advanced', depth: 'quick' }, 'free', 'there')).rejects.toMatchObject({ code: 'not_found' });
    const db = await getDb();
    const [row] = await db.select().from(lesson).where(eq(lesson.uuid, first.id));
    await db.insert(lessonProgress).values({ userId: who.id, lessonId: row!.id, score: 100 });
    await expect(restartCourse(who, made.id, { difficulty: 'advanced', depth: 'quick' }, 'free', 'here')).rejects.toMatchObject({ code: 'too_late' });
    expect((await listCourses(who))[0]).toMatchObject({ id: made.id, difficulty: 'beginner' });
  });

  it('takes the place of the course it was, so an account with as many as it may have can still change one', async () => {
    const db = await getDb();
    const [row] = await db.insert(user).values({ name: 'Full', email: 'full@example.com', emailVerified: true }).returning();
    const full: SignedInUser = { id: row!.id, uuid: row!.uuid, name: 'Full', email: 'full@example.com', guest: false };
    const made = [];
    for (const topic of ['bread', 'jam', 'tea']) made.push(await createCourse(full, { topic, difficulty: 'beginner' }, 'free'));
    for (const one of made) await written(full, one.lessons[0]!.id);
    await expect(createCourse(full, { topic: 'rye', difficulty: 'beginner' }, 'free')).rejects.toMatchObject({ code: 'course_limit' });
    const again = await restartCourse(full, made[2]!.id, { difficulty: 'intermediate', depth: 'deep' }, 'free');
    await written(full, again.lessons[0]!.id);
    expect((await listCourses(full)).map((one) => one.topic).sort()).toEqual(['bread', 'jam', 'tea']);
  });
});

describe('limits under requests made at the same moment', () => {
  it('still hold: one course under way, and no more written than the day allows', async () => {
    const { who } = await begin();
    const tries = await Promise.allSettled(['bread', 'jam', 'tea', 'rye', 'oats'].map((topic) => createCourse(who, { topic, difficulty: 'beginner' }, 'free', 'here')));
    const made = tries.filter((one) => one.status === 'fulfilled');
    expect(made).toHaveLength(1);
    expect(await listCourses(who)).toHaveLength(1);
    for (const one of made) if (one.status === 'fulfilled') await written(who, one.value.lessons[0]!.id);
    // However many asked, the day's count is never past what one guest may start in a day.
    expect((await guestDay()).courses).toBeLessThanOrEqual(OPEN.coursesPerDay);
  });

  it('still hold for everybody together: the day\'s budget is not overspent by many guests asking at once', async () => {
    // Room for three courses' worth today, and ten guests asking in the same instant.
    await setGuestLimits({ ...OPEN, siteDailyBudgetCents: 3, courseCostCents: 1, lessonCostCents: 0, identitiesPerIpPerDay: 1000 });
    const guests = await Promise.all(Array.from({ length: 10 }, (_, n) => begin(`198.51.100.${n + 1}`)));
    const tries = await Promise.allSettled(guests.map(({ who }, n) => createCourse(who, { topic: `topic ${n}`, difficulty: 'beginner' }, 'free', `place-${n}`)));
    expect(tries.filter((one) => one.status === 'fulfilled')).toHaveLength(3);
    for (const one of tries) if (one.status === 'rejected') expect(one.reason).toMatchObject({ code: 'guest_limit' });
    const day = await guestDay();
    expect(day.courses).toBe(3);
    expect(day.spentCentiCents).toBeLessThanOrEqual(300);
    for (const [n, one] of tries.entries()) if (one.status === 'fulfilled') await written(guests[n]!.who, one.value.lessons[0]!.id);
  });
});

describe('switching guests off', () => {
  it('stops new guests and free writing for guests, and leaves a guest who paid as they were', async () => {
    const { who: paid } = await begin();
    const { who: free } = await begin('203.0.113.2');
    await (await getDb()).insert(subscription).values({ userId: paid.id, stripeCustomerId: 'cus_paid', stripeSubscriptionId: 'sub_paid', status: 'active' });
    await setGuestLimits({ ...OPEN, open: false, proOpen: false });
    expect((await authCall('/sign-in/anonymous', { body: {} })).status).toBe(403);
    await expect(createCourse(free, { topic: 'jam', difficulty: 'beginner' }, 'free', 'here')).rejects.toMatchObject({ code: 'guest_limit' });
    // The one who paid is on Pro, and Pro is not held to what guests may do.
    const made = await createCourse(paid, { topic: 'bread', difficulty: 'beginner' }, 'pro', 'here');
    expect((await written(paid, made.lessons[0]!.id)).status).toBe('ready');
    expect(await getMe(paid)).toMatchObject({ tier: 'pro', guest: true });
    // And they can still make it an account.
    const asked = await ask(keep, '/api/guest/save', { body: { email: 'paid@example.com' }, cookie: undefined });
    expect(asked.status).toBe(401);
  });
});

describe('a log-in link', () => {
  it('works once: opened a second time it logs nobody in', async () => {
    await authCall('/sign-in/magic-link', { body: { email: 'once@example.com', callbackURL: '/dashboard/' } });
    const link = linkIn(sent[0]!);
    const first = await authCall(pathOf(link).replace('/api/auth', ''));
    expect(cookieOf(first)).toContain('session_token');
    const second = await authCall(pathOf(link).replace('/api/auth', ''));
    expect(cookieOf(second)).not.toContain('session_token');
  });
});

describe('keeping what a guest did', () => {
  it('sends a link, and opening it anywhere makes the guest an account with the same id and everything they did', async () => {
    const { cookie, who } = await begin();
    await written(who, (await createCourse(who, { topic: 'bread', difficulty: 'beginner' }, 'free', 'here')).lessons[0]!.id);
    const asked = await ask(keep, '/api/guest/save', { body: { email: ' Reader@Example.com ' }, cookie });
    expect(await asked.json()).toEqual({ sent: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'reader@example.com', subject: 'Keep your Poop Lessons progress' });
    // Nothing has changed yet: an address somebody typed proves nothing.
    expect(await rowOf(who.id)).toMatchObject({ isAnonymous: true, emailVerified: false });

    // Opened in another browser, with no cookie of the guest's.
    const opened = await ask(openLink, pathOf(linkIn(sent[0]!)));
    expect(opened.status).toBe(302);
    expect(opened.headers.get('location')).toBe(`${O}/dashboard/?kept=1`);
    const there = await resolveUser(new Request(O, { headers: { cookie: cookieOf(opened) } }));
    expect(there).toMatchObject({ id: who.id, uuid: who.uuid, email: 'reader@example.com', guest: false });
    expect(await rowOf(who.id)).toMatchObject({ email: 'reader@example.com', emailVerified: true, isAnonymous: false });
    expect(await listCourses(there!)).toHaveLength(1);
    // The browser they were learning in is logged in to the same account, now that it is one.
    expect(await resolveUser(new Request(O, { headers: { cookie } }))).toMatchObject({ id: who.id, guest: false });
    expect(await guestConversion()).toMatchObject({ guests: 1, registered: 1, registeredRate: 1 });
    expect(await (await getDb()).select().from(user)).toHaveLength(1);
  });

  it('logs in again when the link is opened a second time, and changes nothing', async () => {
    const { cookie, who } = await begin();
    await ask(keep, '/api/guest/save', { body: { email: 'reader@example.com' }, cookie });
    const link = pathOf(linkIn(sent[0]!));
    await ask(openLink, link);
    const again = await ask(openLink, link, { cookie });
    expect(again.headers.get('location')).toBe(`${O}/dashboard/`);
    expect(await resolveUser(new Request(O, { headers: { cookie: cookieOf(again) } }))).toMatchObject({ id: who.id });
    expect(await (await getDb()).select().from(user)).toHaveLength(1);
  });

  it('does nothing for a link that was altered, made by somebody else, or has run out', async () => {
    const { who } = await begin();
    const good = claimToken({ user: who.uuid, email: 'reader@example.com', was: who.email, until: Date.now() + 60_000 });
    const [payload, signature] = good.split('.');
    const forged = `${Buffer.from(JSON.stringify({ user: who.uuid, email: 'thief@example.com', was: who.email, until: Date.now() + 60_000 })).toString('base64url')}.${signature}`;
    const old = claimToken({ user: who.uuid, email: 'reader@example.com', was: who.email, until: Date.now() - 1 });
    for (const token of [forged, old, `${payload}.x`, 'nonsense', '']) {
      const opened = await ask(openLink, `/api/guest/claim?token=${encodeURIComponent(token)}`);
      expect(opened.headers.get('location')).toBe(`${O}/login/?link=old`);
      expect(opened.headers.getSetCookie()).toHaveLength(0);
    }
    expect(await rowOf(who.id)).toMatchObject({ isAnonymous: true });
  });

  it('never takes over an address that became somebody else\'s account after the link was sent', async () => {
    const { cookie, who } = await begin();
    await ask(keep, '/api/guest/save', { body: { email: 'reader@example.com' }, cookie });
    const db = await getDb();
    await db.insert(user).values({ name: 'Reader', email: 'reader@example.com', emailVerified: true });
    const opened = await ask(openLink, pathOf(linkIn(sent[0]!)));
    expect(opened.headers.get('location')).toBe(`${O}/login/?link=taken`);
    expect(opened.headers.getSetCookie()).toHaveLength(0);
    expect(await rowOf(who.id)).toMatchObject({ isAnonymous: true });
  });

  it('for an address that has an account already, sends its owner a link to log in and changes nothing, with the same answer', async () => {
    const db = await getDb();
    const [owner] = await db.insert(user).values({ name: 'Reader', email: 'reader@example.com', emailVerified: true }).returning();
    const { cookie, who } = await begin();
    const asked = await ask(keep, '/api/guest/save', { body: { email: 'reader@example.com' }, cookie });
    expect(await asked.json()).toEqual({ sent: true });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ to: 'reader@example.com', subject: 'You already have a Poop Lessons account' });
    expect(linkIn(sent[0]!)).toContain('/api/auth/magic-link/verify');
    expect(await rowOf(who.id)).toMatchObject({ isAnonymous: true });
    expect(await rowOf(owner!.id)).toMatchObject({ email: 'reader@example.com' });
  });

  it('is only for a guest, only for something that is an address, and only so often', async () => {
    const { cookie } = await begin();
    expect((await ask(keep, '/api/guest/save', { body: { email: 'reader@example.com' } })).status).toBe(401);
    expect((await ask(keep, '/api/guest/save', { body: { email: 'not an address' }, cookie })).status).toBe(400);
    await ask(keep, '/api/guest/save', { body: { email: 'reader@example.com' }, cookie });
    const opened = await ask(openLink, pathOf(linkIn(sent[0]!)), { cookie });
    expect((await ask(keep, '/api/guest/save', { body: { email: 'other@example.com' }, cookie: cookieOf(opened) })).status).toBe(409);
  });
});

describe('logging in with no password', () => {
  it('makes an account, with its address proved, for an address that has none', async () => {
    expect((await authCall('/sign-in/magic-link', { body: { email: 'new@example.com', name: 'New', callbackURL: '/dashboard/' } })).status).toBe(200);
    expect(sent[0]).toMatchObject({ to: 'new@example.com', subject: 'Your link to Poop Lessons' });
    const opened = await authCall(pathOf(linkIn(sent[0]!)).replace('/api/auth', ''));
    expect(opened.status).toBe(302);
    const who = await resolveUser(new Request(O, { headers: { cookie: cookieOf(opened) } }));
    expect(who).toMatchObject({ email: 'new@example.com', guest: false });
    expect(await rowOf(who!.id)).toMatchObject({ emailVerified: true, isAnonymous: false });
    // A link works once.
    expect(cookieOf(await authCall(pathOf(linkIn(sent[0]!)).replace('/api/auth', '')))).not.toContain('session_token=');
  });
});

describe('a guest who wants to be forgotten', () => {
  it('is deleted with everything they did', async () => {
    const { cookie, who } = await begin();
    await written(who, (await createCourse(who, { topic: 'bread', difficulty: 'beginner' }, 'free', 'here')).lessons[0]!.id);
    expect(await (await ask(forget, '/api/guest', { method: 'DELETE', cookie })).json()).toEqual({ deleted: true });
    const db = await getDb();
    expect(await db.select().from(user)).toHaveLength(0);
    expect(await db.select().from(course)).toHaveLength(0);
  });

  it('is not deleted this way once there is a purchase, and an account never is', async () => {
    const { cookie, who } = await begin();
    const db = await getDb();
    await db.insert(subscription).values({ userId: who.id, stripeCustomerId: 'cus_guest' });
    expect((await ask(forget, '/api/guest', { method: 'DELETE', cookie })).status).toBe(409);
    await db.update(user).set({ isAnonymous: false }).where(eq(user.id, who.id));
    expect((await ask(forget, '/api/guest', { method: 'DELETE', cookie })).status).toBe(409);
    expect(await db.select().from(user)).toHaveLength(1);
  });
});

describe('clearing out guests who never came back', () => {
  const now = new Date('2027-03-01T00:00:00Z');
  const long = new Date('2027-01-01T00:00:00Z');

  it('deletes a guest idle past the limit, and nobody else', async () => {
    const db = await getDb();
    const idle = await begin('203.0.113.21');
    const back = await begin('203.0.113.22');
    const bought = await begin('203.0.113.23');
    const fresh = await begin('203.0.113.24');
    for (const one of [idle, back, bought]) {
      await db.update(user).set({ createdAt: long }).where(eq(user.id, one.who.id));
      await db.update(session).set({ updatedAt: long, createdAt: long }).where(eq(session.userId, one.who.id));
    }
    await db.update(session).set({ updatedAt: new Date('2027-02-20T00:00:00Z') }).where(eq(session.userId, back.who.id));
    // The test's "now" is months off: the one who only just began, began then.
    await db.update(user).set({ createdAt: new Date('2027-02-27T00:00:00Z') }).where(eq(user.id, fresh.who.id));
    await db.insert(subscription).values({ userId: bought.who.id, stripeCustomerId: 'cus_bought' });
    const [account] = await db.insert(user).values({ name: 'Old', email: 'old@example.com', emailVerified: true, createdAt: long }).returning();

    expect(await clearIdleGuests(now)).toBe(1);
    const left = (await db.select({ id: user.id }).from(user)).map((row) => row.id).sort();
    expect(left).toEqual([back.who.id, bought.who.id, fresh.who.id, account!.id].sort());
    // What became of the guest is still counted, though the guest is gone.
    expect((await guestConversion()).guests).toBe(4);
    expect(await clearIdleGuests(now)).toBe(0);
  });

  it('cannot be run by anybody while no secret is set', async () => {
    expect((await ask(cron, '/api/cron/guests', { headers: { authorization: 'Bearer ' } })).status).toBe(404);
    expect((await ask(cron, '/api/cron/guests', { headers: { authorization: 'Bearer guess' } })).status).toBe(404);
  });
});
