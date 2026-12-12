import { SITTING_MINUTES, pauseSitting, resumeSitting, sittingClockAfter, sittingInWords, sittingLabel, sittingLeft, sittingSpent, startSitting, type SittingLength, type SittingRun } from '@pooplessons/lessons';
import { useEffect, useRef, useState } from 'react';
import { keepSitting, readSitting } from '../client/sitting';

/** Once round the ring, in the units the ring is drawn in. */
const ROUND = 2 * Math.PI * 9;

/**
 * A small ring at the top of a lesson that fills over a few minutes, for somebody who wants the sitting to have an
 * end. It is off until they turn it on, and it only ever says the time is up: nothing is stopped or taken away, so
 * an answer half written is still there to finish. It can be paused, for the door or the phone, and gone on with.
 */
export function SittingTimer() {
  const [open, setOpen] = useState(false);
  const [length, setLength] = useState<SittingLength>(null);
  // The sitting's time: what was spent before it was last paused, and when it was set going again.
  const [run, setRun] = useState<SittingRun | null>(null);
  const [now, setNow] = useState(0);
  // Told once that the time is up, they are not told again until they start another round.
  const [told, setTold] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  const start = (next: SittingLength) => {
    const at = Date.now();
    setLength(next);
    setRun(startSitting(at));
    setNow(at);
    setTold(false);
  };

  // What they chose last is only known in the browser, so the clock starts once the lesson is in front of them.
  useEffect(() => start(readSitting()), []);

  const clock = length === null || !run ? null : sittingClockAfter(length, sittingSpent(run, now));
  const over = clock?.over === true;
  const paused = run !== null && run.since === null && !over;

  // The ring moves slowly, so a look at the clock each second is plenty. It stops looking while paused, and once the time is up.
  useEffect(() => {
    if (length === null || over || paused) return;
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [length, over, paused, run]);

  const pause = () => {
    const at = Date.now();
    setNow(at);
    setRun((was) => (was ? (was.since === null ? resumeSitting(was, at) : pauseSitting(was, at)) : was));
    setOpen(false);
  };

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
    <div className="sitting" ref={box} data-open={open} data-on={length !== null} data-over={over} data-paused={paused}>
      <button type="button" className="sitting-button" aria-expanded={open} aria-controls="sitting-sheet" aria-label={sittingLabel(length, clock, paused)} onClick={() => setOpen((was) => !was)}>
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
          <circle className="sitting-track" cx="12" cy="12" r="9" />
          {clock && <circle className="sitting-gone" cx="12" cy="12" r="9" strokeDasharray={`${clock.gone * ROUND} ${ROUND}`} transform="rotate(-90 12 12)" />}
          {/* With no timer set it is a little clock face, so it reads as a timer and not as an empty circle. */}
          {!clock && <path className="sitting-hands" d="M12 7.5V12l3 2" />}
          {/* Paused, it shows the two bars that mean so everywhere, inside the ring where it stopped. */}
          {paused && <path className="sitting-bars" d="M10.2 9.2v5.6M13.8 9.2v5.6" />}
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
        {clock && !over && (
          <div className="sitting-run">
            <span>{paused ? `Paused, ${sittingLeft(clock)}` : sittingLeft(clock)}</span>
            <button type="button" onClick={pause}>
              {paused ? 'Resume' : 'Pause'}
            </button>
          </div>
        )}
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
