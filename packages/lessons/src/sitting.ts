// A timer for one sitting. It is there for somebody who wants the lesson to have an end they chose: a few minutes,
// and then a word that the time is up. It never stops anything. Whatever is being read or answered when it runs out
// carries on, and the choice to stop or keep going is theirs.

/** The lengths on offer, in minutes. The first is the one suggested. */
export const SITTING_MINUTES = [3, 5, 10] as const;

/** A length of sitting in minutes, or nothing for no timer. */
export type SittingLength = (typeof SITTING_MINUTES)[number] | null;

/** What was kept, made safe: only a length on offer counts, and anything else is no timer. */
export function sittingLength(kept: unknown): SittingLength {
  return (SITTING_MINUTES as readonly unknown[]).includes(kept) ? (kept as SittingLength) : null;
}

export interface SittingClock {
  /** How much of the sitting has gone, from 0 at the start to 1 when it is over. */
  gone: number;
  /** Whole minutes still to go, rounded up, so the last minute is still "1 minute left". */
  minutesLeft: number;
  over: boolean;
}

/** Where a sitting of that length stands with that much of it spent, in milliseconds. */
export function sittingClockAfter(minutes: number, spentMs: number): SittingClock {
  const whole = minutes * 60_000;
  const spent = Math.min(Math.max(spentMs, 0), whole);
  return { gone: spent / whole, minutesLeft: Math.ceil((whole - spent) / 60_000), over: spent >= whole };
}

/** Where a sitting of that length stands, having started then and never been paused. A clock that has gone backwards counts as the start. */
export function sittingClock(minutes: number, startedAt: number, now: number): SittingClock {
  return sittingClockAfter(minutes, now - startedAt);
}

// A sitting can be paused: the door, the phone, a child. Paused, its time stands still, and going on picks it up
// where it was left. So a sitting's time is kept as two things: what had been spent when it was last paused, and
// when it was set going again.

export interface SittingRun {
  /** Milliseconds spent before the stretch now running. */
  banked: number;
  /** When the stretch now running began, or null while it is paused. */
  since: number | null;
}

/** A sitting set going now, with nothing spent. */
export function startSitting(now: number): SittingRun {
  return { banked: 0, since: now };
}

/** How much of a sitting has been spent, in milliseconds. Time while paused is not counted, and a clock that went backwards adds nothing. */
export function sittingSpent(run: SittingRun, now: number): number {
  return run.banked + (run.since === null ? 0 : Math.max(now - run.since, 0));
}

/** The sitting, paused now. Pausing one that is paused changes nothing. */
export function pauseSitting(run: SittingRun, now: number): SittingRun {
  return run.since === null ? run : { banked: sittingSpent(run, now), since: null };
}

/** The sitting, going again from now with what was spent before. One that is going is left as it is. */
export function resumeSitting(run: SittingRun, now: number): SittingRun {
  return run.since === null ? { banked: run.banked, since: now } : run;
}

const WORDS: Record<number, string> = { 3: 'three', 5: 'five', 10: 'ten' };

/** The length in words, for a sentence: "three minutes". */
export function sittingInWords(minutes: number): string {
  return `${WORDS[minutes] ?? minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

/** What the ring says to somebody who cannot see it. */
export function sittingLabel(length: SittingLength, clock: SittingClock | null, paused = false): string {
  if (length === null || !clock) return 'Sitting timer, off';
  if (clock.over) return `Sitting timer, your ${sittingInWords(length)} are up`;
  return `Sitting timer, ${paused ? 'paused with ' : ''}${sittingLeft(clock)}`;
}

/** How long is left, in words: "2 minutes left". */
export function sittingLeft(clock: SittingClock): string {
  return `${clock.minutesLeft} ${clock.minutesLeft === 1 ? 'minute' : 'minutes'} left`;
}
