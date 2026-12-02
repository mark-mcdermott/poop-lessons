/** The Poop Lessons mark: the Professor's head, glasses on. Drawn here so it takes the page's colours. */
export function Mascot({ size = 36 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path
        d="M33 5c5 4 7 7 5 12 7 1 11 5 10 11 6 2 10 6 10 12 0 9-8 15-26 15S6 49 6 40c0-6 4-10 10-12-1-6 3-10 10-11-2-5 1-8 7-12z"
        fill="var(--color-ink)"
      />
      <g fill="none" stroke="var(--color-paper)" strokeWidth="2.6" strokeLinecap="round">
        <circle cx="23.5" cy="37" r="6.2" />
        <circle cx="40.5" cy="37" r="6.2" />
        <path d="M29.7 36.5c1.6-1.3 3-1.3 4.6 0" />
        <path d="M26 48.5c4 3 8 3 12 0" />
      </g>
    </svg>
  );
}

/** Three short strokes of yellow, fanned out: put one either side of a heading. */
export function Cheer() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="var(--color-yellow)" strokeWidth="3.2" strokeLinecap="round" aria-hidden="true">
      <path d="M3 5 15 9M2 13h12M4 21l11-4" />
    </svg>
  );
}

/**
 * Three yellow drops flying off a heading: fat at the far end, fine at the end
 * nearer the words. As drawn it goes on the left of the heading; the one on
 * the right is this turned round.
 */
export function Burst() {
  const drop = 'M0 -2.3A2.3 2.3 0 0 0 0 2.3L10.5 1A1 1 0 0 0 10.5 -1Z';
  return (
    <svg className="burst" viewBox="0 0 16 24" fill="var(--color-yellow)" aria-hidden="true">
      <path d={drop} transform="translate(4.2 3.6) rotate(27)" />
      <path d={drop} transform="translate(2.6 12)" />
      <path d={drop} transform="translate(4.2 20.4) rotate(-27)" />
    </svg>
  );
}

/**
 * The rippled bottom edge of a card: so many waves across, whatever the
 * card's width. It carries the card's side borders down and round the waves.
 */
export function WaveEdge({ waves, className }: { waves: number; className?: string }) {
  const step = 100 / waves;
  const [top, bottom] = [4, 17];
  let edge = `M0 0 V${top}`;
  for (let wave = 0; wave < waves; wave++) {
    const from = wave * step;
    edge += ` C${from + step / 4} ${top} ${from + step / 4} ${bottom} ${from + step / 2} ${bottom} S${from + (step * 3) / 4} ${top} ${from + step} ${top}`;
  }
  edge += ' V0';
  return (
    <svg className={className} viewBox="0 0 100 20" preserveAspectRatio="none" aria-hidden="true">
      <path d={`${edge} Z`} fill="var(--color-paper)" />
      <path d={edge} fill="none" stroke="var(--color-ink)" strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
