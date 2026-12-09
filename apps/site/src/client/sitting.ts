// Whether somebody likes a timer on their lessons, and how long. It is kept in the browser beside how the pages
// look, since it is a habit of one person at one screen and nothing the server needs to know.

import { sittingLength, type SittingLength } from '@pooplessons/lessons';

const KEY = 'pooplessons.sitting';

/** The length they chose last, or nothing if they chose none or the browser will not say. */
export function readSitting(): SittingLength {
  try {
    return sittingLength(JSON.parse(window.localStorage.getItem(KEY) ?? 'null'));
  } catch {
    return null;
  }
}

/** Keeps it for the next lesson and the next visit. */
export function keepSitting(length: SittingLength): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(length));
  } catch {
    // A browser that will not keep it still times this lesson.
  }
}
