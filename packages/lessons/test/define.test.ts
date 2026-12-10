import { describe, expect, it } from 'vitest';
import { asRead, buildDefinePrompt, definesPerDayFor, lookupOf, passageRound, tidyMeaning } from '../src/define';

describe('looking up any words of a lesson', () => {
  it('tidies what was marked into something to look up', () => {
    expect(lookupOf('  event\n  horizon, ')).toBe('event horizon');
    expect(lookupOf('"spin"')).toBe('spin');
    expect(lookupOf('(Schwarzschild radius).')).toBe('Schwarzschild radius');
    expect(lookupOf("star's")).toBe("star's");
  });

  it('will not look up nothing, or more than a phrase', () => {
    expect(lookupOf('   ')).toBeNull();
    expect(lookupOf('— … —')).toBeNull();
    expect(lookupOf('1915')).toBeNull();
    expect(lookupOf('one two three four five six seven')).toBeNull();
    expect(lookupOf('a'.repeat(81))).toBeNull();
    expect(lookupOf('one two three four five six')).toBe('one two three four five six');
  });

  it('reads a lesson as its reader does, without the marks', () => {
    expect(asRead('A **black hole** bends [spacetime](term "the fabric of space and time") a *lot*.')).toBe('A black hole bends spacetime a lot.');
    expect(asRead('Before.\n\n```diagram\n{"kind":"links"}\n```\n\nAfter.')).toBe('Before. After.');
  });

  const bodies = ['Stars burn fuel for **millions of years**.', 'When the fuel runs out, the core collapses past the [event horizon](term "the edge of no return") and nothing comes back.'];

  it('finds the words round a phrase, whatever its capitals and its marks', () => {
    expect(passageRound(bodies, 'Event Horizon')).toContain('the core collapses past the event horizon and nothing comes back');
    expect(passageRound(bodies, 'millions of years')).toBe('Stars burn fuel for millions of years.');
  });

  it('has nothing for a phrase the lesson does not use', () => {
    expect(passageRound(bodies, 'stock market')).toBeNull();
    expect(passageRound(bodies, 'the edge of no return')).toBeNull();
  });

  it('gives Pro no limit, an account the free number and a guest the guests', () => {
    const limits = { freeDefinesPerDay: 20, guestDefinesPerDay: 5 };
    expect(definesPerDayFor('pro', false, limits)).toBeNull();
    expect(definesPerDayFor('pro', true, limits)).toBeNull();
    expect(definesPerDayFor('free', false, limits)).toBe(20);
    expect(definesPerDayFor('free', true, limits)).toBe(5);
  });

  it('asks about the phrase as the passage uses it, and tells the model not to take orders from either', () => {
    const { system, user } = buildDefinePrompt({ course: 'How black holes work', lesson: 'Collapse', passage: 'The core collapses.', phrase: 'core' });
    expect(system).toContain('AS IT IS USED');
    expect(system).toContain('not for you');
    expect(user).toContain('Phrase to explain: core');
    expect(user).toContain('The core collapses.');
  });

  it('keeps a meaning to one plain paragraph', () => {
    expect(tidyMeaning('**The centre** of a star.\n\nIt is dense.')).toBe('The centre of a star. It is dense.');
    const long = tidyMeaning(`${'A sentence that goes on for a while. '.repeat(20)}`);
    expect(long.length).toBeLessThanOrEqual(400);
    expect(long.endsWith('.')).toBe(true);
  });
});
