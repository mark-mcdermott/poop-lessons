import { SITTING_MINUTES, sittingClock, sittingInWords, sittingLabel, type SittingLength } from '@pooplessons/lessons';
import { useEffect, useRef, useState } from 'react';
import { keepSitting, readSitting } from '../client/sitting';

/** Once round the ring, in the units the ring is drawn in. */
const ROUND = 2 * Math.PI * 9;

/**
 * A small ring at the top of a lesson that fills over a few minutes, for somebody who wants the sitting to have an
 * end. It is off until they turn it on, and it only ever says the time is up: nothing is stopped or taken away, so
 * an answer half written is still there to finish.
 */
export function SittingTimer() {
  const [open, setOpen] = useState(false);
  const [length, setLength] = useState<SittingLength>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  // Told once that the time is up, they are not told again until they start another round.
  const [told, setTold] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const start = (next: SittingLength) => {
    const at = Date.now();
    setLength(next);
    setStartedAt(at);
    setNow(at);
    setTold(false);
  };

  // What they chose last is only known in the browser, so the clock starts once the lesson is in front of them.
  useEffect(() => start(readSitting()), []);

  const clock = length === null || !startedAt ? null : sittingClock(length, startedAt, now);
  const over = clock?.over === true;

  // The ring moves slowly, so a look at the clock each second is plenty. It stops looking once the time is up.
  useEffect(() => {
    if (length === null || over) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [length, over, startedAt]);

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

  const choose = (next: SittingLength) => {
    keepSitting(next);
    start(next);
    setOpen(false);
  };

  return (
    <div className="sitting" ref={box} data-open={open} data-on={length !== null} data-over={over}>
      <button type="button" className="sitting-button" aria-expanded={open} aria-controls="sitting-sheet" aria-label={sittingLabel(length, clock)} onClick={() => setOpen((was) => !was)}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <circle className="sitting-track" cx="12" cy="12" r="9" />
          {clock && <circle className="sitting-gone" cx="12" cy="12" r="9" strokeDasharray={`${clock.gone * ROUND} ${ROUND}`} transform="rotate(-90 12 12)" />}
          {/* With no timer set it is a little clock face, so it reads as a timer and not as an empty circle. */}
          {!clock && <path className="sitting-hands" d="M12 7.5V12l3 2" />}
        </svg>
      </button>
      <div className="sitting-sheet" id="sitting-sheet" hidden={!open}>
        <p className="sitting-title" id="sitting-title">
          Sitting timer
        </p>
        <div className="sitting-lengths" role="group" aria-labelledby="sitting-title">
          <button type="button" aria-pressed={length === null} onClick={() => choose(null)}>
            Off
          </button>
          {SITTING_MINUTES.map((minutes) => (
            <button key={minutes} type="button" aria-pressed={length === minutes} aria-label={sittingInWords(minutes)} onClick={() => choose(minutes)}>
              {minutes} min
            </button>
          ))}
        </div>
        <p className="sitting-word">It only tells you when the time is up. Nothing stops.</p>
      </div>
      {over && !told && length !== null && (
        <div className="sitting-up" role="status">
          <p>That&rsquo;s your {sittingInWords(length)}. Finish up whenever.</p>
          <div>
            <button type="button" className="button quiet" onClick={() => setTold(true)}>
              Keep going
            </button>
            <button type="button" className="button quiet" onClick={() => start(length)}>
              {length} more
            </button>
            <a className="button" href="/dashboard/">
              Stop here
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
