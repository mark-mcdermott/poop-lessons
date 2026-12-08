import { describe, expect, it } from 'vitest';
import { tutorPerDayFor } from '../src/plan';
import { tutorInvite } from '../src/tutor';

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

describe('what the way in to the tutor says', () => {
  it('fits the part it is under', () => {
    expect(tutorInvite('hook', false)).toMatch(/^Curious/);
    expect(tutorInvite('mechanism', false)).toMatch(/another way/);
    expect(tutorInvite('reveal', false)).toMatch(/follow-up/);
    expect(tutorInvite('check', false)).toMatch(/^Stuck/);
  });

  it('offers the why after a wrong answer, and calls a guess that was off a surprise', () => {
    expect(tutorInvite('check', true)).toMatch(/^Not sure why/);
    expect(tutorInvite('predict', true)).toMatch(/^Surprised/);
  });
});
