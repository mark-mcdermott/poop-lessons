/** What an address ends in when it means "take me to the box where a topic is typed". */
export const START = '#start';

/**
 * Puts the reader in the box where a topic is typed, if this page has one:
 * brought into view, and ready to type into, with whatever is already in it
 * left as it was, and lit for a moment so it is seen. It says whether there was a box to go to.
 */
export function focusTopic(): boolean {
  const box = document.querySelector<HTMLTextAreaElement>('.topic-bar:not([hidden]) .topic-input');
  if (!box) return false;
  // The page moves only if the box is not all in sight. Where it is, it and its arrow stay exactly where they are.
  const place = box.getBoundingClientRect();
  if (place.top < 0 || place.bottom > window.innerHeight) box.scrollIntoView({ block: 'center', behavior: 'smooth' });
  box.focus({ preventScroll: true });
  // A moment of the button's yellow in the box, so the eye that was on the button finds where to type.
  // Taken off and put back, so a second press shows it again.
  box.classList.remove('shown');
  void box.offsetWidth;
  box.classList.add('shown');
  return true;
}
