import type { Me } from '@pooplessons/lessons';

/** Somebody's picture. Until pictures can be uploaded, it is their initial on a disc of yellow. */
export function Avatar({ me, size = 'small' }: { me: Me; size?: 'small' | 'big' }) {
  const initial = (me.name.trim()[0] ?? me.email[0] ?? '?').toUpperCase();
  return (
    <span className="avatar" data-size={size} aria-hidden="true">
      {initial}
    </span>
  );
}
