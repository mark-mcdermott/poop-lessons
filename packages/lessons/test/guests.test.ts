import { describe, expect, it } from 'vitest';
import { costOf, DEFAULT_GUEST_LIMITS, guestLimitsSchema, readGuestLimits, roomFor } from '../src/guests';

describe('what a guest may do, as kept', () => {
  it('is closed and modest until somebody sets otherwise', () => {
    expect(DEFAULT_GUEST_LIMITS.open).toBe(false);
    expect(DEFAULT_GUEST_LIMITS.activeCourses).toBe(1);
    expect(guestLimitsSchema.safeParse(DEFAULT_GUEST_LIMITS).success).toBe(true);
    expect(readGuestLimits(null)).toEqual(DEFAULT_GUEST_LIMITS);
    expect(readGuestLimits('open')).toEqual(DEFAULT_GUEST_LIMITS);
  });

  it('keeps each sensible number and falls back for each that is not, so a bad edit cannot open the doors', () => {
    const read = readGuestLimits({ open: 'yes', lessonsPerDay: 20, siteDailyBudgetCents: -5, activeCourses: 2.5, somethingElse: 9, idleDays: 14 });
    expect(read).toEqual({ ...DEFAULT_GUEST_LIMITS, lessonsPerDay: 20, idleDays: 14 });
    expect(readGuestLimits({ open: true }).open).toBe(true);
  });
});

describe('what all guests together may have in a day', () => {
  const limits = { ...DEFAULT_GUEST_LIMITS, siteCoursesPerDay: 2, siteLessonsPerDay: 3, siteDailyBudgetCents: 4, courseCostCents: 1, lessonCostCents: 0.5 };
  const day = (courses: number, lessons: number, spentCentiCents: number) => ({ identities: 0, courses, lessons, spentCentiCents });

  it('reckons a cost in hundredths of a cent, so a fraction of a cent adds up', () => {
    expect(costOf('course', limits)).toBe(100);
    expect(costOf('lesson', limits)).toBe(50);
  });

  it('has room until the count is reached', () => {
    expect(roomFor('course', day(1, 0, 100), limits)).toBe('ok');
    expect(roomFor('course', day(2, 0, 200), limits)).toBe('count');
    expect(roomFor('lesson', day(0, 3, 150), limits)).toBe('count');
  });

  it('has no room once one more would go past the budget, whatever the count', () => {
    expect(roomFor('lesson', day(0, 0, 350), limits)).toBe('ok');
    expect(roomFor('lesson', day(0, 0, 351), limits)).toBe('budget');
    expect(roomFor('course', day(0, 0, 350), limits)).toBe('budget');
    expect(roomFor('lesson', day(0, 0, 0), { ...limits, siteDailyBudgetCents: 0 })).toBe('budget');
  });
});
