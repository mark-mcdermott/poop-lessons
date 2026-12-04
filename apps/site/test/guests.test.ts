import { DEFAULT_GUEST_LIMITS } from '@pooplessons/lessons';
import { beforeEach, describe, expect, it } from 'vitest';
import { GET, PUT } from '../src/pages/api/admin/guests';
import { getDb } from '../src/server/db';
import { guestUsage, rateLimit, setting } from '../src/server/db/schema';
import { addressOf, guestDay, guestLimits, isPerson, mayBeginAsGuest, setGuestLimits, spendForGuest, usePersonCheck } from '../src/server/guests';

// What stands between guests and the model's bill, against a real Postgres in
// memory: the limits as kept, the counts against them, and the check that a
// guest is a person.

const OPEN = { ...DEFAULT_GUEST_LIMITS, open: true };
const noon = new Date('2026-12-04T12:00:00Z');
const refusal = (words: RegExp) => ({ code: 'guest_limit', message: expect.stringMatching(words) as unknown });

beforeEach(async () => {
  const db = await getDb();
  await db.delete(guestUsage);
  await db.delete(rateLimit);
  await db.delete(setting);
  await setGuestLimits(OPEN);
});

describe('the limits', () => {
  it('are closed until set, and are what was last set after that', async () => {
    const db = await getDb();
    await db.delete(setting);
    await setGuestLimits({ ...DEFAULT_GUEST_LIMITS });
    expect((await guestLimits(0)).open).toBe(false);
    await setGuestLimits({ ...OPEN, lessonsPerDay: 5 });
    expect(await guestLimits(0)).toMatchObject({ open: true, lessonsPerDay: 5 });
  });

  it('are refused when not whole or not sensible, and nothing changes', async () => {
    await expect(setGuestLimits({ open: true })).rejects.toMatchObject({ code: 'bad_request' });
    await expect(setGuestLimits({ ...OPEN, lessonsPerDay: -1 })).rejects.toMatchObject({ code: 'bad_request' });
    await expect(setGuestLimits({ ...OPEN, siteDailyBudgetCents: 'lots' })).rejects.toMatchObject({ code: 'bad_request' });
    expect(await guestLimits(0)).toEqual(OPEN);
  });
});

describe('what a guest may have written', () => {
  it('is nothing while guests are not let in', async () => {
    await setGuestLimits({ ...OPEN, open: false });
    await expect(spendForGuest('course', { id: 1 }, 'here', noon)).rejects.toMatchObject(refusal(/not open/));
    expect(await mayBeginAsGuest('here', noon)).toBe(false);
    expect(await guestDay(noon)).toMatchObject({ courses: 0, lessons: 0, spentCentiCents: 0 });
  });

  it('is so many lessons a day for one guest, and the count starts again the next day', async () => {
    await setGuestLimits({ ...OPEN, lessonsPerDay: 3 });
    for (let lesson = 0; lesson < 3; lesson += 1) await spendForGuest('lesson', { id: 1 }, 'here', noon);
    await expect(spendForGuest('lesson', { id: 1 }, 'here', noon)).rejects.toMatchObject(refusal(/in a day without an account/));
    // Another guest is not held to the first one's count.
    await spendForGuest('lesson', { id: 2 }, 'here', noon);
    // Late the same day is still the same day; the next day is not.
    await expect(spendForGuest('lesson', { id: 1 }, 'here', new Date('2026-12-04T23:59:00Z'))).rejects.toMatchObject({ code: 'guest_limit' });
    await spendForGuest('lesson', { id: 1 }, 'here', new Date('2026-12-05T00:01:00Z'));
  });

  it('is so many courses a day from one address, however many guests it is', async () => {
    await setGuestLimits({ ...OPEN, coursesPerIpPerDay: 2, coursesPerDay: 5 });
    await spendForGuest('course', { id: 1 }, 'here', noon);
    await spendForGuest('course', { id: 2 }, 'here', noon);
    await expect(spendForGuest('course', { id: 3 }, 'here', noon)).rejects.toMatchObject(refusal(/from where you are/));
    await spendForGuest('course', { id: 3 }, 'elsewhere', noon);
    // A lesson is not counted by address: its page may have been open a while.
    await spendForGuest('lesson', { id: 3 }, 'here', noon);
  });

  it('is so many for all guests together, and the day\'s count and cost are kept', async () => {
    await setGuestLimits({ ...OPEN, siteLessonsPerDay: 2, lessonCostCents: 1.5 });
    await spendForGuest('lesson', { id: 1 }, null, noon);
    await spendForGuest('lesson', { id: 2 }, null, noon);
    await expect(spendForGuest('lesson', { id: 3 }, null, noon)).rejects.toMatchObject(refusal(/come back tomorrow/));
    expect(await guestDay(noon)).toMatchObject({ lessons: 2, spentCentiCents: 300 });
    await spendForGuest('lesson', { id: 3 }, null, new Date('2026-12-05T08:00:00Z'));
  });

  it('stops at the day\'s budget, though the counts have room', async () => {
    await setGuestLimits({ ...OPEN, siteDailyBudgetCents: 3, courseCostCents: 2, lessonCostCents: 1 });
    await spendForGuest('course', { id: 1 }, null, noon);
    await spendForGuest('lesson', { id: 1 }, null, noon);
    await expect(spendForGuest('lesson', { id: 1 }, null, noon)).rejects.toMatchObject(refusal(/come back tomorrow/));
    await expect(spendForGuest('course', { id: 2 }, null, noon)).rejects.toMatchObject({ code: 'guest_limit' });
    expect(await guestDay(noon)).toMatchObject({ courses: 1, lessons: 1, spentCentiCents: 300 });
  });

  it('never goes past a limit when many ask at once', async () => {
    await setGuestLimits({ ...OPEN, siteLessonsPerDay: 5, lessonsPerDay: 100 });
    const asked = await Promise.allSettled(Array.from({ length: 20 }, (_, guest) => spendForGuest('lesson', { id: guest + 1 }, null, noon)));
    expect(asked.filter((one) => one.status === 'fulfilled')).toHaveLength(5);
    expect((await guestDay(noon)).lessons).toBe(5);
  });

  it('takes nothing from what all guests may have when one guest is past their own limit', async () => {
    await setGuestLimits({ ...OPEN, lessonsPerDay: 1 });
    await spendForGuest('lesson', { id: 1 }, null, noon);
    await expect(spendForGuest('lesson', { id: 1 }, null, noon)).rejects.toMatchObject({ code: 'guest_limit' });
    expect((await guestDay(noon)).lessons).toBe(1);
  });
});

describe('beginning as a guest', () => {
  it('is so many a day from one address', async () => {
    await setGuestLimits({ ...OPEN, identitiesPerIpPerDay: 2 });
    expect(await mayBeginAsGuest('here', noon)).toBe(true);
    expect(await mayBeginAsGuest('here', noon)).toBe(true);
    expect(await mayBeginAsGuest('here', noon)).toBe(false);
    expect(await mayBeginAsGuest('elsewhere', noon)).toBe(true);
  });
});

describe('where a request came from', () => {
  const from = (headers: Record<string, string>) => addressOf(new Request('https://pooplessons.com/', { headers }));

  it('is named the same for the same address, differently for another, and never as the address itself', () => {
    const one = from({ 'x-real-ip': '203.0.113.9' });
    expect(one).toBe(from({ 'x-forwarded-for': '203.0.113.9, 10.0.0.1' }));
    expect(one).not.toBe(from({ 'x-real-ip': '203.0.113.10' }));
    expect(one).toMatch(/^[0-9a-f]{24}$/);
    expect(one).not.toContain('203');
    expect(from({})).toBeNull();
  });
});

describe('a person, and not a script', () => {
  it('is asked of Cloudflare on the server, with the secret, and believed only when it says yes', async () => {
    const asked: string[][] = [];
    const was = usePersonCheck(async (token, secret) => {
      asked.push([token, secret]);
      return token === 'good';
    });
    expect(await isPerson('good', 'the-secret', true)).toBe(true);
    expect(await isPerson('bad', 'the-secret', true)).toBe(false);
    expect(asked).toEqual([
      ['good', 'the-secret'],
      ['bad', 'the-secret'],
    ]);
    usePersonCheck(was);
  });

  it('is no without a token, and no when Cloudflare cannot be reached', async () => {
    const was = usePersonCheck(async () => {
      throw new Error('unreachable');
    });
    expect(await isPerson(null, 'the-secret', true)).toBe(false);
    expect(await isPerson('', 'the-secret', true)).toBe(false);
    expect(await isPerson('any', 'the-secret', true)).toBe(false);
    usePersonCheck(was);
  });

  it('fails shut on the live site when no secret key is set, and is let through on a laptop', async () => {
    expect(await isPerson('any', undefined, true)).toBe(false);
    expect(await isPerson('any', undefined, false)).toBe(true);
  });
});

describe('the page that sets the limits', () => {
  it('is not there for anybody logged out', async () => {
    const answer = await GET({ request: new Request('https://pooplessons.test/api/admin/guests'), url: new URL('https://pooplessons.test/api/admin/guests') } as never);
    expect(answer.status).toBe(401);
    const put = await PUT({ request: new Request('https://pooplessons.test/api/admin/guests', { method: 'PUT', body: JSON.stringify(OPEN) }), url: new URL('https://pooplessons.test/api/admin/guests') } as never);
    expect(put.status).toBe(401);
    expect(await guestLimits(0)).toEqual(OPEN);
  });
});
