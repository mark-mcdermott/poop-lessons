// A photograph of the real thing, part way through a lesson. A page of writing about black holes is better for
// the one picture anybody has taken of one. The lesson's writer cannot know what pictures exist or where, so it
// only says what to look up, by the name an encyclopedia would give it, and the site looks: Wikipedia is asked
// for the article of that name and the picture at its head, and for who made the picture and on what terms. Only
// a picture free to reuse is shown, with its maker and its licence under it. One that cannot be found is left
// out without a word, which is why the writing must never lean on it.

import { z } from 'zod';

/** A picture found for a lesson, with what has to be said about it. */
/** Where Wikipedia keeps its pictures. Nothing from anywhere else is ever shown, whatever a lesson says. */
const fromWikimedia = (url: string) => /^https:\/\/upload\.wikimedia\.org\//.test(url);
const onWikimedia = (url: string) => /^https:\/\/([a-z-]+\.wikipedia|commons\.wikimedia)\.org\//.test(url);

export const pictureSchema = z.object({
  src: z.string().url().refine(fromWikimedia),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  /** What the lesson's writer said of it. */
  caption: z.string(),
  /** Who made it, in plain words. */
  credit: z.string(),
  /** The terms it may be reused on, as they are usually written: "CC BY-SA 4.0". */
  license: z.string(),
  /** Where those terms are set out, if anywhere. */
  licenseUrl: z.string().url().startsWith('https://').nullable(),
  /** The picture's own page, where its full credit is. */
  page: z.string().url().refine(onWikimedia),
  /** The article it heads, for what the picture is of. */
  title: z.string(),
});
export type Picture = z.infer<typeof pictureSchema>;

/** How many pictures one lesson may have. More than this and it is an album. */
export const PICTURES_PER_LESSON = 2;

export const PICTURE_GUIDANCE = [
  'A PHOTO of the real thing. When the lesson is about something a reader should SEE (a place, an animal, a machine, a building, a person, a famous photograph or painting, a thing in the sky), put one callout where it first comes up:',
  '- "> **Photo:** <what to look up> | <a caption of one sentence>". What to look up is the NAME of the thing as an encyclopedia would title its article ("Messier 87", "Hagia Sophia", "Tardigrade", "Ada Lovelace"): a name, not a description, and one thing, not two.',
  `- At most ${PICTURES_PER_LESSON} in a lesson, and none where there is nothing to see: not for an abstract idea, and never in place of a diagram.`,
  '- It is looked up for you, and LEFT OUT if no picture free to use is found. So the writing must stand without it: never write "as the picture shows" or "pictured here", and let the caption say only what such a picture would show.',
].join('\n');

/** What a lesson asks to have looked up. */
export interface PictureAsk {
  /** The whole line as written, to be put something in place of. */
  line: string;
  query: string;
  caption: string;
}

// "Photo", because "Picture this" is already the name of an aside.
const ASK = /^>\s*\*\*Photo:\*\*\s*(.+)$/gim;

/** Every picture a piece of a lesson asks for, in the order asked. */
export function pictureAsks(body: string): PictureAsk[] {
  return [...body.matchAll(ASK)].flatMap((found) => {
    const [query = '', ...rest] = found[1]!.split('|');
    const name = query.replace(/[*_`"“”]/g, '').trim();
    return name ? [{ line: found[0], query: name.slice(0, 120), caption: rest.join('|').replace(/[*_`]/g, '').trim() }] : [];
  });
}

/**
 * A piece of a lesson with each thing it asked to have looked up put in as the picture found, or taken out where
 * none was. A picture goes in as a fenced block the page knows how to draw. What is left never mentions one that
 * is not there.
 */
export function withPictures(body: string, found: (ask: PictureAsk) => Picture | null): string {
  let out = body;
  for (const ask of pictureAsks(body)) {
    const picture = found(ask);
    out = out.replace(ask.line, picture ? ['```photo', JSON.stringify(picture), '```'].join('\n') : '');
  }
  return out.replace(/\n{3,}/g, '\n\n').trim();
}

/** A picture as the page reads it back out of a lesson, or null if what is there is not one. */
export function readPicture(text: string): Picture | null {
  try {
    const read = pictureSchema.safeParse(JSON.parse(text));
    return read.success ? read.data : null;
  } catch {
    return null;
  }
}

// ---- Reading what Wikipedia answers --------------------------------------------

const searchSchema = z.object({
  query: z.object({
    pages: z.array(
      z.object({
        title: z.string(),
        index: z.number().optional(),
        pageimage: z.string().optional(),
        fullurl: z.string().optional(),
        thumbnail: z.object({ source: z.string().url(), width: z.number(), height: z.number() }).optional(),
      }),
    ),
  }),
});

/** The article that best answers a look-up and has a picture at its head: its name, that picture's file, and the picture at a size to show. Null if none has. */
export function readWikiSearch(answer: unknown): { title: string; file: string; src: string; width: number; height: number } | null {
  const read = searchSchema.safeParse(answer);
  if (!read.success) return null;
  const best = read.data.query.pages
    .filter((page) => page.thumbnail && page.pageimage)
    // A picture too small to see anything in is no use, and a drawing of a logo or a map pin is usually an SVG.
    .filter((page) => page.thumbnail!.width >= 320 && !/\.svg$/i.test(page.pageimage!))
    .sort((a, b) => (a.index ?? 99) - (b.index ?? 99))[0];
  return best ? { title: best.title, file: best.pageimage!, src: best.thumbnail!.source, width: best.thumbnail!.width, height: best.thumbnail!.height } : null;
}

const meta = z.object({ value: z.string() }).optional();
const imageSchema = z.object({
  query: z.object({
    pages: z.array(
      z.object({
        imageinfo: z
          .array(z.object({ descriptionurl: z.string().url(), extmetadata: z.object({ Artist: meta, Credit: meta, LicenseShortName: meta, LicenseUrl: meta }).optional() }))
          .optional(),
      }),
    ),
  }),
});

/** Words out of the markup Wikipedia keeps a credit in: the tags off, the spaces single, and not a paragraph of it. */
export function plainCredit(html: string): string {
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length > 90 ? `${text.slice(0, 89).trimEnd()}…` : text;
}

/** The terms a picture may be shown on here: the free ones, where anybody may reuse it if they say whose it is. */
const FREE = /^(cc0|cc[ -]by(-sa)?\b|public domain|pd\b|no restrictions)/i;

/** Who made a picture and on what terms, from what Wikipedia says of its file. Null unless the terms are free ones and somebody can be credited. */
export function readWikiImage(answer: unknown): Pick<Picture, 'credit' | 'license' | 'licenseUrl' | 'page'> | null {
  const read = imageSchema.safeParse(answer);
  const info = read.success ? read.data.query.pages[0]?.imageinfo?.[0] : undefined;
  const license = info?.extmetadata?.LicenseShortName?.value.trim();
  if (!info || !license || !FREE.test(license)) return null;
  const credit = plainCredit(info.extmetadata?.Artist?.value ?? '') || plainCredit(info.extmetadata?.Credit?.value ?? '');
  // A picture in the public domain needs nobody named. Any other free licence asks that its maker be.
  if (!credit && !/^(cc0|public domain|pd\b|no restrictions)/i.test(license)) return null;
  const terms = info.extmetadata?.LicenseUrl?.value;
  return { credit: credit || 'Unknown', license, licenseUrl: terms && /^https?:\/\//.test(terms) ? terms.replace(/^http:/, 'https:') : null, page: info.descriptionurl };
}

/** Where to ask for the article that answers a look-up, with the picture at its head if that picture is free to reuse. */
export function wikiSearchUrl(query: string): string {
  const ask = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', generator: 'search', gsrsearch: query, gsrnamespace: '0', gsrlimit: '3', prop: 'pageimages|info', piprop: 'name|thumbnail', pithumbsize: '960', pilicense: 'free', inprop: 'url' });
  return `https://en.wikipedia.org/w/api.php?${ask}`;
}

/** Where to ask who made a picture and on what terms. */
export function wikiImageUrl(file: string): string {
  const ask = new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', titles: `File:${file}`, prop: 'imageinfo', iiprop: 'extmetadata|url', iiextmetadatafilter: 'Artist|Credit|LicenseShortName|LicenseUrl' });
  return `https://en.wikipedia.org/w/api.php?${ask}`;
}
