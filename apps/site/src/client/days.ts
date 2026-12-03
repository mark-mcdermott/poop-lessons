import type { Progress } from '@pooplessons/lessons';

const DAY_MS = 86_400_000;
/** The fewest days the chart shows: a week, so that a first day is one of seven and not a lone bar. */
export const FEWEST = 7;

export interface Slot {
  day: string;
  lessons: number;
  /** Not here yet: a place for a day still to come. */
  ahead: boolean;
  today: boolean;
}

/**
 * The days the chart shows. It starts on the day of the first lesson while
 * that is within the last two weeks, so there are no empty days from before
 * there was anything to do. It is never fewer than a week: early on, the days
 * still to come stand as empty places waiting to be filled.
 */
export function slotsOf(days: Progress['days'], firstDay: string | null): Slot[] {
  const today = days.at(-1)?.day ?? '';
  const from = firstDay ? Math.max(0, days.findIndex((entry) => entry.day >= firstDay)) : days.length - 1;
  const slots: Slot[] = days.slice(from).map((entry) => ({ ...entry, ahead: false, today: entry.day === today }));
  for (let ahead = 1; slots.length < FEWEST; ahead += 1) {
    const day = new Date(Date.parse(`${today}T00:00:00Z`) + ahead * DAY_MS).toISOString().slice(0, 10);
    slots.push({ day, lessons: 0, ahead: true, today: false });
  }
  return slots;
}
