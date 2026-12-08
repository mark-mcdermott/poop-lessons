import { describe, expect, it } from 'vitest';
import { CHEERS, cheer, miss, MISSES, twist, TWISTS } from '../src/client/cheers';

// What is said over an answer. The lists are words, so what can be checked is
// what must never be in them.

describe('what is said over an answer', () => {
  it('has plenty to say for each moment, and says nothing twice', () => {
    for (const list of [CHEERS, MISSES, TWISTS]) expect(new Set(list).size).toBe(list.length);
    expect(CHEERS.length).toBeGreaterThanOrEqual(100);
    expect(MISSES.length).toBeGreaterThanOrEqual(50);
    expect(TWISTS.length).toBeGreaterThanOrEqual(20);
  });

  it('never calls a right answer luck', () => {
    expect(CHEERS.filter((said) => /guess|luck|fluke/i.test(said))).toEqual([]);
  });

  it('is never unkind over a wrong one', () => {
    const unkind = /stupid|dumb|idiot|dummy|moron|fool\b|loser|pathetic|embarrass|terrible|awful|bad at/i;
    expect([...MISSES, ...TWISTS].filter((said) => unkind.test(said))).toEqual([]);
  });

  it('swears in none of them, so the edition for the app stores can say them all', () => {
    const curse = /\b(shit\w*|fuck\w*|bullshit|asshole\w*|bitch\w*|damn\w*|crap\w*|hell)\b/i;
    expect([...CHEERS, ...MISSES, ...TWISTS].filter((said) => curse.test(said))).toEqual([]);
  });

  it('keeps each short enough to be a heading of two lines on a phone, and no more', () => {
    expect([...CHEERS, ...MISSES, ...TWISTS].filter((said) => said.length > 30)).toEqual([]);
  });

  it('picks from the right list', () => {
    expect(CHEERS).toContain(cheer());
    expect(MISSES).toContain(miss());
    expect(TWISTS).toContain(twist());
  });
});
