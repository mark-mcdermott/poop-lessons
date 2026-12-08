// How the pages look to whoever is reading: how big the words are, and whether
// the lights are on. It is kept in the browser, since it is about a screen and
// a pair of eyes and not about an account: a phone at night and a desk by day
// may each want their own. Nothing here is sent to the server.
//
// The same two things are set by a few lines in layouts/Base.astro before the
// page is drawn, so a dark page never flashes light first. Those lines read
// what is kept here, under the same name and in the same shape.

const KEY = 'pooplessons.look';

/** The sizes on offer, as a percentage of the size the site was drawn at. The second is that size. */
export const SIZES = [90, 100, 112.5, 125, 145] as const;
const USUAL = 1;

/** What the browser's bar is tinted, to go with the page under it. */
const BAR = { light: '#bfe5d7', dark: '#10241f' };

export interface Look {
  /** Which of `SIZES`. */
  size: number;
  dark: boolean;
}

export const USUAL_LOOK: Look = { size: USUAL, dark: false };

/** What was kept, made safe: anything missing or odd becomes the usual. */
export function readLook(): Look {
  try {
    const kept = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<Look> | null;
    const size = Number.isInteger(kept?.size) && kept!.size! >= 0 && kept!.size! < SIZES.length ? kept!.size! : USUAL;
    return { size, dark: kept?.dark === true };
  } catch {
    return USUAL_LOOK;
  }
}

/** Makes the page in front of them look that way, now. */
export function showLook(look: Look): void {
  const page = document.documentElement;
  // Every size on the site is counted from this one, so the whole page grows with it: words, buttons and the room round them.
  page.style.fontSize = look.size === USUAL ? '' : `${SIZES[look.size]}%`;
  if (look.dark) page.dataset.theme = 'dark';
  else delete page.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', look.dark ? BAR.dark : BAR.light);
}

/** Shows it and keeps it for the next page and the next visit. */
export function keepLook(look: Look): void {
  showLook(look);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(look));
  } catch {
    // A browser that will not keep it still shows it on this page.
  }
}
