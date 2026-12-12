import { describe, expect, it } from 'vitest';
import { pauseSitting, resumeSitting, sittingClockAfter, sittingLeft, sittingSpent, startSitting, sittingClock, sittingInWords, sittingLabel, sittingLength } from '../src/sitting';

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

describe('a sitting that is paused', () => {
  const start = 1_700_000_000_000;
  const minute = 60_000;

  it('stands still while paused and picks up where it was left', () => {
    let run = startSitting(start);
    run = pauseSitting(run, start + minute);
    // Ten minutes at the door: none of it counts.
    expect(sittingSpent(run, start + 11 * minute)).toBe(minute);
    run = resumeSitting(run, start + 11 * minute);
    expect(sittingSpent(run, start + 12 * minute)).toBe(2 * minute);
    expect(sittingClockAfter(3, sittingSpent(run, start + 12 * minute))).toEqual({ gone: 2 / 3, minutesLeft: 1, over: false });
  });

  it('can be paused and gone on with more than once', () => {
    let run = startSitting(start);
    run = resumeSitting(pauseSitting(run, start + minute), start + 5 * minute);
    run = resumeSitting(pauseSitting(run, start + 6 * minute), start + 20 * minute);
    expect(sittingSpent(run, start + 21 * minute)).toBe(3 * minute);
    expect(sittingClockAfter(3, sittingSpent(run, start + 21 * minute)).over).toBe(true);
  });

  it('is not changed by pausing twice or going on twice', () => {
    const paused = pauseSitting(startSitting(start), start + minute);
    expect(pauseSitting(paused, start + 9 * minute)).toBe(paused);
    const going = resumeSitting(paused, start + 2 * minute);
    expect(resumeSitting(going, start + 9 * minute)).toBe(going);
  });

  it('adds nothing for a clock that went backwards', () => {
    expect(sittingSpent(startSitting(start), start - minute)).toBe(0);
  });

  it('says it is paused to somebody who cannot see the ring', () => {
    const clock = sittingClockAfter(5, minute);
    expect(sittingLabel(5, clock, true)).toBe('Sitting timer, paused with 4 minutes left');
    expect(sittingLabel(5, clock)).toBe('Sitting timer, 4 minutes left');
    expect(sittingLeft(sittingClockAfter(5, 4 * minute + 1))).toBe('1 minute left');
  });
});
