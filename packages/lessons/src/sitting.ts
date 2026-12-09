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

/** Where a sitting of that length stands, having started then. A clock that has gone backwards counts as the start. */
export function sittingClock(minutes: number, startedAt: number, now: number): SittingClock {
  const whole = minutes * 60_000;
  const spent = Math.min(Math.max(now - startedAt, 0), whole);
  return { gone: spent / whole, minutesLeft: Math.ceil((whole - spent) / 60_000), over: spent >= whole };
}

const WORDS: Record<number, string> = { 3: 'three', 5: 'five', 10: 'ten' };

/** The length in words, for a sentence: "three minutes". */
export function sittingInWords(minutes: number): string {
  return `${WORDS[minutes] ?? minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
}

/** What the ring says to somebody who cannot see it. */
export function sittingLabel(length: SittingLength, clock: SittingClock | null): string {
  if (length === null || !clock) return 'Sitting timer, off';
  if (clock.over) return `Sitting timer, your ${sittingInWords(length)} are up`;
  return `Sitting timer, ${clock.minutesLeft} ${clock.minutesLeft === 1 ? 'minute' : 'minutes'} left`;
}
