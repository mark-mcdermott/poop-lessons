import { useEffect, useRef, useState } from 'react';
import { keepLook, readLook, SIZES, USUAL_LOOK, type Look } from '../client/look';

/** What each size is called, said aloud and under the buttons. */
const NAMES = ['Small', 'Usual', 'Large', 'Larger', 'Largest'] as const;

/**
 * Bigger or smaller words, and the lights on or off, from the top of every page. It is one press away and not in
 * Settings, since somebody who cannot read the page comfortably should not have to read their way to the fix.
 */
export function LookButton() {
  const [open, setOpen] = useState(false);
  const [look, setLook] = useState<Look>(USUAL_LOOK);
  const box = useRef<HTMLDivElement>(null);

  // What is kept is only known in the browser, so it is read once the button is there.
  useEffect(() => setLook(readLook()), []);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const change = (next: Look) => {
    setLook(next);
    keepLook(next);
  };

  return (
    <div className="look" ref={box} data-open={open}>
      <button type="button" className="look-button" aria-expanded={open} aria-controls="look-sheet" aria-label="Text size and dark mode" onClick={() => setOpen((was) => !was)}>
        <span aria-hidden="true">
          A<small>a</small>
        </span>
      </button>
      <div className="look-sheet" id="look-sheet" hidden={!open}>
        <p className="look-title" id="look-size">
          Text size
        </p>
        <div className="look-size" role="group" aria-labelledby="look-size">
          <button type="button" aria-label="Smaller text" disabled={look.size === 0} onClick={() => change({ ...look, size: look.size - 1 })}>
            <span aria-hidden="true">A</span>
          </button>
          <span className="look-steps" aria-hidden="true">
            {SIZES.map((size, at) => (
              <i key={size} data-on={at <= look.size} />
            ))}
          </span>
          <button type="button" aria-label="Bigger text" disabled={look.size === SIZES.length - 1} onClick={() => change({ ...look, size: look.size + 1 })}>
            <span aria-hidden="true">A</span>
          </button>
        </div>
        <p className="look-name" role="status">
          {NAMES[look.size]}
        </p>
        <button type="button" className="look-dark" role="switch" aria-checked={look.dark} onClick={() => change({ ...look, dark: !look.dark })}>
          <span>Dark mode</span>
          <i aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
