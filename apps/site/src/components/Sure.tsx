import { useEffect, useRef, useState } from 'react';

/** A question to be answered yes or no before something is done. */
export interface Asking {
  /** The question, as the box's heading. */
  title: string;
  /** What saying yes does, and what cannot be undone. */
  body: string;
  /** The words on the button that goes ahead. */
  yes: string;
  /** Whether going ahead takes something away for good: the button is then the red one. */
  danger?: boolean;
}

let ask: ((asking: Asking) => Promise<boolean>) | null = null;

/**
 * Asks before something is done that cannot be taken back, in a box of the site's own, and answers true only
 * for a yes. Where the box has not been put on the page, the browser's own question is asked instead, so
 * nothing is ever done unasked.
 */
export function sure(asking: Asking): Promise<boolean> {
  return ask ? ask(asking) : Promise.resolve(window.confirm(`${asking.title} ${asking.body}`));
}

/**
 * The box `sure` asks in: one for the whole page. It looks like the site's other boxes, where the browser's
 * own looks like the computer's. Escape, the cross, the page behind it and "Keep it" all mean no.
 */
export function Sure() {
  const [asking, setAsking] = useState<Asking | null>(null);
  const answer = useRef<((yes: boolean) => void) | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const keep = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    ask = (next) =>
      new Promise<boolean>((resolve) => {
        // A question still open when another is asked is answered no.
        answer.current?.(false);
        answer.current = resolve;
        setAsking(next);
      });
    return () => {
      ask = null;
      answer.current?.(false);
    };
  }, []);

  useEffect(() => {
    if (!asking || dialog.current?.open) return;
    dialog.current?.showModal();
    // The keyboard starts on the safe answer, so Enter by habit takes nothing away.
    keep.current?.focus();
  }, [asking]);

  function say(yes: boolean) {
    answer.current?.(yes);
    answer.current = null;
    if (dialog.current?.open) dialog.current.close();
    setAsking(null);
  }

  if (!asking) return null;
  return (
    <dialog
      className="ask sure"
      ref={dialog}
      role="alertdialog"
      aria-labelledby="sure-title"
      aria-describedby="sure-body"
      onClose={() => say(false)}
      // A press on the page behind the box is a no. The box fills itself, so a press whose target is the box is one outside its words.
      onClick={(event) => {
        if (event.target !== dialog.current) return;
        const box = dialog.current.getBoundingClientRect();
        const inside = event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom;
        if (!inside) say(false);
      }}
    >
      <button type="button" className="ask-shut" aria-label="Close" onClick={() => say(false)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <div className="stack" style={{ '--gap': '1.1rem' } as React.CSSProperties}>
        <h2 className="form-title" id="sure-title">
          {asking.title}
        </h2>
        <p id="sure-body">{asking.body}</p>
        <div className="sure-row">
          <button type="button" className="button quiet" ref={keep} onClick={() => say(false)}>
            {asking.danger ? 'Keep it' : 'Not now'}
          </button>
          <button type="button" className={asking.danger ? 'button danger' : 'button'} onClick={() => say(true)}>
            {asking.yes}
          </button>
        </div>
      </div>
    </dialog>
  );
}
