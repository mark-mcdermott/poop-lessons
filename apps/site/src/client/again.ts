// A page that will not come up is loaded again, once. A tab left open overnight can be brought back by the phone
// holding an old page that asks for files the site no longer has, or that trips over something kept from before;
// loading it afresh mends both. Once only, and not again for five minutes, so a page that is really broken is
// not loaded round and round. The layout's own script does the same for a page whose script never arrives at
// all (layouts/Base.astro), under the same name here.

const KEY = 'pooplessons.again';
const REST = 5 * 60_000;

/** Whether this page was loaded again a little while ago, and so should not be once more. */
export function triedAgain(): boolean {
  try {
    return Date.now() - Number(window.sessionStorage.getItem(KEY) ?? 0) < REST;
  } catch {
    // A browser that will not say is taken to have tried, so nothing can go round.
    return true;
  }
}

/** Loads the page again, unless it has just been. True if it is being loaded again. */
export function tryAgain(): boolean {
  if (triedAgain()) return false;
  try {
    window.sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}
