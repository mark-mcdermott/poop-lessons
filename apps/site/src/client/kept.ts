import { useEffect, useState } from 'react';
import { api, ApiError } from './api';

// What a page was last told, kept in the browser so the page can draw at once
// the next time instead of sitting empty while it asks again. Like the kept
// answer to "who is logged in", it is only a first guess: the page always
// asks, and what comes back replaces it. Logging in or out throws it all away.

const PREFIX = 'pooplessons.kept:';
/** Things fetched ahead for a page that must not show anything old: used once, and only if still fresh. */
const READY = 'pooplessons.ready:';

function read<T>(path: string): T | undefined {
  try {
    const found = window.localStorage.getItem(PREFIX + path);
    return found === null ? undefined : (JSON.parse(found) as T);
  } catch {
    return undefined;
  }
}

function write(path: string, value: unknown): void {
  try {
    window.localStorage.setItem(PREFIX + path, JSON.stringify(value));
  } catch {
    // Full, or not allowed: the page just waits for its answer next time.
  }
}

/** What was kept for `path` last time, however old. Only ever a first guess: whoever shows it asks again. */
export function kept<T>(path: string): T | undefined {
  return read<T>(path);
}

/** Keeps something for `path`, for a page that looks after its own copy as it goes. */
export function keep(path: string, value: unknown): void {
  write(path, value);
}

/** Forgets everything kept. For when who is logged in changes. */
export function forgetKept(): void {
  try {
    for (const key of Object.keys(window.localStorage)) {
      if (key.startsWith(PREFIX) || key.startsWith(READY)) window.localStorage.removeItem(key);
    }
  } catch {
    // Nothing to forget.
  }
}

/**
 * Fetches something ahead of the page that will want it, for pages (a lesson,
 * the review queue) where an old copy would be wrong. It is stamped with the
 * time, and `take` hands it over once, only while it is still fresh.
 */
export function preload(path: string): void {
  try {
    const found = JSON.parse(window.localStorage.getItem(READY + path) ?? 'null') as { at: number } | null;
    if (found && Date.now() - found.at < 90_000) return;
  } catch {
    // Unreadable: fetch it again.
  }
  api
    .get<unknown>(path)
    .then((value) => {
      try {
        window.localStorage.setItem(READY + path, JSON.stringify({ at: Date.now(), value }));
      } catch {
        // Not kept: the page will ask for itself.
      }
    })
    .catch(() => {});
}

/** What was fetched ahead for `path`, if it is recent enough to trust. Taking it uses it up. */
export function take<T>(path: string, freshForMs = 120_000): T | undefined {
  try {
    const text = window.localStorage.getItem(READY + path);
    if (text === null) return undefined;
    window.localStorage.removeItem(READY + path);
    const found = JSON.parse(text) as { at: number; value: T };
    return Date.now() - found.at < freshForMs ? found.value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * While somebody sits on one page, gets the others ready: the lists, the
 * shop, each course's own page, and the two things most likely to be pressed
 * next, which are the next lesson and any review that is due.
 */
export async function preloadNext(reviewsDue: number, shop: boolean): Promise<void> {
  const here = window.location.pathname;
  warm('/api/progress');
  if (shop) warm('/api/store/catalog');
  if (reviewsDue > 0 && !here.startsWith('/review')) preload('/api/review');
  try {
    type Listed = { courses: { id: string; nextLessonId: string | null }[] };
    let listed = read<Listed>('/api/courses');
    if (!listed) {
      listed = await api.get<Listed>('/api/courses');
      write('/api/courses', listed);
    }
    for (const course of listed.courses.slice(0, 5)) warm(`/api/courses/${course.id}`);
    const next = listed.courses.find((course) => course.nextLessonId)?.nextLessonId;
    if (next && !here.startsWith('/learn')) preload(`/api/lessons/${next}`);
  } catch {
    // Getting ahead is a nicety: if it fails, each page still asks for itself.
  }
}

/** Asks again for something another page shows, because what is kept for it has just gone out of date. */
export function freshen(path: string): void {
  api
    .get<unknown>(path)
    .then((answer) => write(path, answer))
    .catch(() => {});
}

/** Asks for something ahead of the page that will want it, if nothing is kept for it yet. */
export function warm(path: string): void {
  if (read(path) !== undefined) return;
  api
    .get<unknown>(path)
    .then((answer) => write(path, answer))
    .catch(() => {});
}

/**
 * The answer to a GET: what was kept from last time straight away, then the
 * fresh answer when it arrives. `data` is `undefined` only on a first visit,
 * before anything has come back. Pass `null` for nothing to ask yet.
 */
export function useKept<T>(path: string | null): { data: T | undefined; error: Error | null; /** Whether `data` is this visit's answer, and not what was kept from an earlier one. */ fresh: boolean } {
  const [data, setData] = useState<T | undefined>(() => (path ? read<T>(path) : undefined));
  const [error, setError] = useState<Error | null>(null);
  const [fresh, setFresh] = useState(false);

  useEffect(() => {
    if (!path) return;
    let stale = false;
    setData(read<T>(path));
    setError(null);
    setFresh(false);
    api
      .get<T>(path)
      .then((answer) => {
        write(path, answer);
        if (stale) return;
        setData(answer);
        setFresh(true);
      })
      .catch((thrown) => {
        if (stale) return;
        // Not allowed to see it any more: what was kept goes. Any other trouble leaves it showing.
        if (thrown instanceof ApiError && (thrown.status === 401 || thrown.status === 404)) {
          try {
            window.localStorage.removeItem(PREFIX + path);
          } catch {
            // Nothing kept.
          }
          setData(undefined);
        }
        setError(thrown instanceof Error ? thrown : new Error('Something went wrong.'));
      });
    return () => {
      stale = true;
    };
  }, [path]);

  return { data, error, fresh };
}
