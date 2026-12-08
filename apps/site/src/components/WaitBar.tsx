import { useEffect, useState } from 'react';

/** How often the bar is moved on. */
const TICK_MS = 250;

/** A length of time in the words a person would use: to the nearest five seconds, or in minutes past ninety. */
function about(ms: number): string {
  const seconds = Math.max(5, Math.round(ms / 5000) * 5);
  if (seconds < 90) return `about ${seconds} seconds`;
  return `about ${Math.round(seconds / 60)} minutes`;
}

/**
 * How far along a wait probably is. Nothing says how much of a lesson has
 * been written: the model answers all at once. So the bar goes by the clock
 * and by how long such a wait usually is, and is honest about being a guess
 * in the one way a bar can be: it slows as it fills and never reaches the
 * end until the thing is there. At the usual time it is four fifths across.
 *
 * `startedMs` is how long the wait had been going when this was first shown,
 * so somebody who arrives part way through a writing sees it part way along.
 */
export function WaitBar({ usualMs, startedMs = 0, says = true }: { usualMs: number; startedMs?: number; says?: boolean }) {
  const [began] = useState(() => Date.now() - startedMs);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), TICK_MS);
    return () => window.clearInterval(timer);
  }, []);
  const gone = Math.max(0, now - began);
  // 1 - e^(-1.6t): 80% at the usual time, 96% at twice it, and never all the way.
  const across = Math.min(0.97, 1 - Math.exp((-1.6 * gone) / usualMs));
  const late = gone > usualMs * 1.6;
  return (
    <div className="wait-bar">
      <div className="wait-track" role="progressbar" aria-label="How far along the writing probably is" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(across * 100)}>
        <i style={{ width: `${(across * 100).toFixed(1)}%` }} />
      </div>
      {says && <p className="note">{late ? 'This one is taking longer than usual. It is still being written.' : `Usually ${about(usualMs)}.`}</p>}
    </div>
  );
}
