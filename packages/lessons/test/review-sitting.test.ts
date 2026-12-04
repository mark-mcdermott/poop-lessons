import { describe, expect, it } from 'vitest';
import { offeredNow, REVIEW_REST_MS, REVIEW_SITTING } from '../src/review';

const now = new Date('2026-12-04T12:00:00Z');
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);

describe('how many due questions are offered at once', () => {
  it('is all of them when there are few', () => {
    expect(offeredNow(0, [], now)).toEqual({ offered: 0, held: 0, moreAt: null });
    expect(offeredNow(3, [], now)).toEqual({ offered: 3, held: 0, moreAt: null });
    expect(offeredNow(REVIEW_SITTING, [], now)).toEqual({ offered: 5, held: 0, moreAt: null });
  });

  it('is a handful when there are many, with the rest kept back and no time given while some are still offered', () => {
    expect(offeredNow(16, [], now)).toEqual({ offered: 5, held: 11, moreAt: null });
    expect(offeredNow(16, [ago(2), ago(1)], now)).toEqual({ offered: 3, held: 13, moreAt: null });
  });

  it('is none once a handful has been reviewed this hour, and says when a place comes free', () => {
    const done = [ago(10), ago(9), ago(8), ago(7), ago(6)];
    expect(offeredNow(11, done, now)).toEqual({ offered: 0, held: 11, moreAt: new Date(ago(10).getTime() + REVIEW_REST_MS).toISOString() });
  });

  it('gives each place back an hour after it was used', () => {
    const done = [ago(61), ago(60), ago(59), ago(30), ago(5)];
    expect(offeredNow(11, done, now).offered).toBe(2);
    expect(offeredNow(11, [ago(61), ago(62), ago(63), ago(64), ago(65)], now)).toEqual({ offered: 5, held: 6, moreAt: null });
  });

  it('keeps nothing back, and gives no time, when what is left fits', () => {
    expect(offeredNow(2, [ago(3), ago(2), ago(1)], now)).toEqual({ offered: 2, held: 0, moreAt: null });
    expect(offeredNow(0, [ago(5), ago(4), ago(3), ago(2), ago(1)], now)).toEqual({ offered: 0, held: 0, moreAt: null });
  });
});
