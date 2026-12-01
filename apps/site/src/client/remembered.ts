import type { Me } from '@pooplessons/lessons';
import { forgetKept } from './kept';

// The last answer to "who is logged in", kept in the browser so the next page
// can draw at once instead of waiting to be told again. It is only ever a
// first guess: every page still asks, and what the server says replaces it.
// Logging in, logging out and deleting the account all throw it away.

const KEY = 'pooplessons.me';

export const remembered = {
  /** `undefined` when nothing is kept, `null` when the last answer was "nobody". */
  get(): Me | null | undefined {
    try {
      const kept = window.localStorage.getItem(KEY);
      return kept === null ? undefined : (JSON.parse(kept) as Me | null);
    } catch {
      return undefined;
    }
  },
  set(me: Me | null): void {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(me));
    } catch {
      // A browser that will not keep it just waits for the answer each time.
    }
  },
  /** Forgets who was logged in, and with them everything kept about their pages. */
  forget(): void {
    forgetKept();
    try {
      window.localStorage.removeItem(KEY);
    } catch {
      // Nothing was kept, then.
    }
  },
};
