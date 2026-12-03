import { describe, expect, it } from 'vitest';
import { slotsOf } from '../src/client/days';

/** Fourteen days ending on the 14th, with lessons on the days given. */
function days(lessons: Record<number, number> = {}) {
  return Array.from({ length: 14 }, (_, index) => ({ day: `2026-03-${String(index + 1).padStart(2, '0')}`, lessons: lessons[index + 1] ?? 0 }));
}

describe('the days the progress chart shows', () => {
  it('is a week starting today, before there is a lesson', () => {
    const slots = slotsOf(days(), null);
    expect(slots.map((slot) => slot.day)).toEqual(['2026-03-14', '2026-03-15', '2026-03-16', '2026-03-17', '2026-03-18', '2026-03-19', '2026-03-20']);
    expect(slots.map((slot) => slot.ahead)).toEqual([false, true, true, true, true, true, true]);
    expect(slots[0]?.today).toBe(true);
  });

  it('starts on the day of the first lesson and fills the week out with days to come', () => {
    const slots = slotsOf(days({ 12: 2, 14: 1 }), '2026-03-12');
    expect(slots).toHaveLength(7);
    expect(slots.filter((slot) => !slot.ahead).map((slot) => slot.lessons)).toEqual([2, 0, 1]);
    expect(slots[2]?.today).toBe(true);
  });

  it('grows a day at a time once the first week is full', () => {
    const slots = slotsOf(days({ 5: 1 }), '2026-03-05');
    expect(slots).toHaveLength(10);
    expect(slots.some((slot) => slot.ahead)).toBe(false);
  });

  it('is the last two weeks for anyone who started before them', () => {
    const slots = slotsOf(days({ 1: 1, 14: 3 }), '2026-01-20');
    expect(slots).toHaveLength(14);
    expect(slots.at(-1)).toMatchObject({ lessons: 3, today: true, ahead: false });
  });
});
