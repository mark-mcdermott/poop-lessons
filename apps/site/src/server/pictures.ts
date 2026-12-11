// Finding the pictures a lesson asked for. The lesson's writer names a thing to look up; here Wikipedia is asked
// for the article of that name and the picture at its head, then for who made the picture and on what terms. It
// is done once, as the lesson is written, and what is found is kept in the lesson, so reading a lesson asks
// Wikipedia nothing but the picture itself.
//
// Nothing here may spoil a lesson. A look-up that fails, is slow, or finds a picture that is not free to reuse
// gives no picture, and the lesson is as it would have been without one.

import { WIKIPEDIA_API_URL } from 'astro:env/server';
import { PICTURES_PER_LESSON, pictureAsks, readWikiImage, readWikiSearch, wikiImageUrl, wikiSearchUrl, withPictures, type GeneratedLesson, type Picture } from '@pooplessons/lessons';

type Fetcher = (url: string) => Promise<unknown>;

/** How long Wikipedia is given to answer. A lesson that took half a minute to write does not wait long for a picture. */
const WAIT_MS = 5000;

/** Wikipedia asks that whoever calls it says who they are. */
const WHO = 'PoopLessons/1.0 (https://pooplessons.com; pictures for lessons)';

const ask: Fetcher = async (asked) => {
  // WIKIPEDIA_API_URL points somewhere other than Wikipedia: the fake model, on a machine that cannot reach it.
  const url = WIKIPEDIA_API_URL ? asked.replace('https://en.wikipedia.org', WIKIPEDIA_API_URL.replace(/\/$/, '')) : asked;
  const response = await fetch(url, { headers: { 'User-Agent': WHO, 'Api-User-Agent': WHO, Accept: 'application/json' }, signal: AbortSignal.timeout(WAIT_MS) });
  if (!response.ok) throw new Error(`Wikipedia answered ${response.status}.`);
  return response.json();
};

/** A stand-in for Wikipedia, for tests: nothing in a test reaches the network. Null puts the real one back. */
let standIn: Fetcher | null = null;
export function usePictureSource(fetcher: Fetcher | null): void {
  standIn = fetcher;
}

/** The picture for something looked up, or null: none found, not free to reuse, or Wikipedia did not answer. */
export async function findPicture(query: string, caption = ''): Promise<Picture | null> {
  const fetcher = standIn ?? ask;
  try {
    const article = readWikiSearch(await fetcher(wikiSearchUrl(query)));
    if (!article) return null;
    const terms = readWikiImage(await fetcher(wikiImageUrl(article.file)));
    if (!terms) return null;
    return { src: article.src, width: article.width, height: article.height, caption, title: article.title, ...terms };
  } catch (error) {
    console.warn(`No picture for "${query}".`, error instanceof Error ? error.message : error);
    return null;
  }
}

/**
 * A lesson with the pictures it asked for found and put in, and the ones that were not found taken out. Only so
 * many are looked up, the first ones asked for, and the same thing asked for twice is shown once.
 */
export async function withFoundPictures(lesson: GeneratedLesson): Promise<GeneratedLesson> {
  const asks = lesson.segments.flatMap((part) => pictureAsks(part.body));
  if (asks.length === 0) return lesson;
  const wanted = [...new Set(asks.map((entry) => entry.query.toLowerCase()))].slice(0, PICTURES_PER_LESSON);
  const found = new Map<string, Picture | null>();
  await Promise.all(wanted.map(async (query) => found.set(query, await findPicture(asks.find((entry) => entry.query.toLowerCase() === query)!.query))));
  const shown = new Set<string>();
  return {
    ...lesson,
    segments: lesson.segments.map((part) => ({
      ...part,
      body: withPictures(part.body, (entry) => {
        const key = entry.query.toLowerCase();
        const picture = found.get(key);
        if (!picture || shown.has(key)) return null;
        shown.add(key);
        return { ...picture, caption: entry.caption };
      }),
    })),
  };
}
