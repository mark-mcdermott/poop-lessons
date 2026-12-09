import { describe, expect, it } from 'vitest';
import { sittingClock, sittingInWords, sittingLabel, sittingLength } from '../src/sitting';

describe('a timer for one sitting', () => {
  const start = 1_000_000;
  const minute = 60_000;

  it('keeps only a length that is on offer', () => {
    expect(sittingLength(3)).toBe(3);
    expect(sittingLength(10)).toBe(10);
    expect(sittingLength(4)).toBeNull();
    expect(sittingLength('3')).toBeNull();
    expect(sittingLength(undefined)).toBeNull();
  });

  it('starts empty with every minute to go', () => {
    expect(sittingClock(3, start, start)).toEqual({ gone: 0, minutesLeft: 3, over: false });
  });

  it('counts the last part of a minute as a minute left', () => {
    const clock = sittingClock(3, start, start + 2 * minute + 1);
    expect(clock.minutesLeft).toBe(1);
    expect(clock.over).toBe(false);
    expect(clock.gone).toBeCloseTo(2 / 3, 3);
  });

  it('is over at the end and stays full after it', () => {
    expect(sittingClock(3, start, start + 3 * minute)).toEqual({ gone: 1, minutesLeft: 0, over: true });
    expect(sittingClock(3, start, start + 30 * minute)).toEqual({ gone: 1, minutesLeft: 0, over: true });
  });

  it('treats a clock that went backwards as the start', () => {
    expect(sittingClock(5, start, start - minute)).toEqual({ gone: 0, minutesLeft: 5, over: false });
  });

  it('says the length in words', () => {
    expect(sittingInWords(3)).toBe('three minutes');
    expect(sittingInWords(10)).toBe('ten minutes');
  });

  it('says where it stands to somebody who cannot see the ring', () => {
    expect(sittingLabel(null, null)).toBe('Sitting timer, off');
    expect(sittingLabel(5, sittingClock(5, start, start + 4 * minute + 10))).toBe('Sitting timer, 1 minute left');
    expect(sittingLabel(5, sittingClock(5, start, start + minute))).toBe('Sitting timer, 4 minutes left');
    expect(sittingLabel(3, sittingClock(3, start, start + 3 * minute))).toBe('Sitting timer, your three minutes are up');
  });
});
