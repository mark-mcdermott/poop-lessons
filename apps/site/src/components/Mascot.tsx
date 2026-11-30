/** The pooplessons mark. Drawn here so it takes the page's colours. */
export function Mascot({ size = 30 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} aria-hidden="true">
      <path
        d="M32 6c5 4 8 7 6 12 7 1 11 5 10 11 6 2 9 6 9 11 0 8-7 14-25 14S7 48 7 40c0-5 3-9 9-11-1-6 3-10 10-11-2-5 1-8 6-12z"
        fill="var(--color-brown)"
      />
      <circle cx="25" cy="37" r="4.5" fill="var(--color-paper)" />
      <circle cx="39" cy="37" r="4.5" fill="var(--color-paper)" />
      <circle cx="26" cy="37.5" r="2" fill="var(--color-ink)" />
      <circle cx="40" cy="37.5" r="2" fill="var(--color-ink)" />
      <path d="M26 45c4 3.5 8 3.5 12 0" fill="none" stroke="var(--color-ink)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}
