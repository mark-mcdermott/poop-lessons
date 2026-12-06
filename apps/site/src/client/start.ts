/** What an address ends in when it means "take me to the box where a topic is typed". */
export const START = '#start';

/**
 * Puts the reader in the box where a topic is typed, if this page has one:
 * brought into view, and ready to type into, with whatever is already in it
 * left as it was. It says whether there was a box to go to.
 */
export function focusTopic(): boolean {
  const box = document.querySelector<HTMLInputElement>('.topic-bar:not([hidden]) .topic-input');
  if (!box) return false;
  box.scrollIntoView({ block: 'center', behavior: 'smooth' });
  box.focus({ preventScroll: true });
  return true;
}
