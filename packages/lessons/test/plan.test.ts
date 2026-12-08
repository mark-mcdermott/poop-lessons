import { describe, expect, it } from 'vitest';
import { tutorPerDayFor } from '../src/plan';

describe('questions for the tutor in a day', () => {
  const limits = { freeTutorPerDay: 3, guestTutorPerDay: 1 };

  it('has no limit on Pro, whoever has it', () => {
    expect(tutorPerDayFor('pro', false, limits)).toBeNull();
    expect(tutorPerDayFor('pro', true, limits)).toBeNull();
  });

  it('gives a free account a few and a guest fewer', () => {
    expect(tutorPerDayFor('free', false, limits)).toBe(3);
    expect(tutorPerDayFor('free', true, limits)).toBe(1);
  });

  it('gives none when none is set', () => {
    expect(tutorPerDayFor('free', false, { freeTutorPerDay: 0, guestTutorPerDay: 0 })).toBe(0);
  });
});
