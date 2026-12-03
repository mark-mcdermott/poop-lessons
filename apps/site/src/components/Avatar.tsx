import type { Me } from '@pooplessons/lessons';

/** Somebody's picture: their own if they have given one, and their initial on a disc of yellow if not. */
export function Avatar({ me, size = 'small' }: { me: Me; size?: 'small' | 'big' }) {
  const initial = (me.name.trim()[0] ?? me.email[0] ?? '?').toUpperCase();
  return (
    <span className="avatar" data-size={size} data-own={me.avatar ? true : undefined} aria-hidden="true">
      {me.avatar ? <img src={me.avatar} alt="" width={256} height={256} /> : initial}
    </span>
  );
}
