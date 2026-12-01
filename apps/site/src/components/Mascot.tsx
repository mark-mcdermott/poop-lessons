/** The pooplessons mark: the Professor's head, glasses on. Drawn here so it takes the page's colours. */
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
