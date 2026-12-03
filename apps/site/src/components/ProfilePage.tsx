import { useRef, useState } from 'react';
import { api, said } from '../client/api';
import { PICTURE_TYPES, squarePicture } from '../client/picture';
import type { Account } from '../client/useMe';
import { Avatar } from './Avatar';

/** Who somebody is here: their picture, their name and the address they log in with. */
export function ProfilePage({ me, refresh }: Account) {
  const chooser = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'keeping' | 'removing' | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!me) return null;

  async function keep(file: File | undefined) {
    if (!file) return;
    setBusy('keeping');
    setError(null);
    try {
      await api.post('/api/avatar', await squarePicture(file));
      await refresh();
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setBusy(null);
      // Emptied, so choosing the same file again is still a change.
      if (chooser.current) chooser.current.value = '';
    }
  }

  async function remove() {
    setBusy('removing');
    setError(null);
    try {
      await api.remove('/api/avatar');
      await refresh();
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="wrap stack" style={{ '--gap': '1.5rem' } as React.CSSProperties}>
      <div>
        <h1 className="page-title" style={{ fontSize: 'clamp(2rem, 7vw, 3rem)' }}>
          Profile
        </h1>
      </div>
      <section className="sheet profile">
        <Avatar me={me} size="big" />
        <div className="stack" style={{ '--gap': '0.3rem' } as React.CSSProperties}>
          <h2>{me.name}</h2>
          <p>{me.email}</p>
          <p className="note">
            Level {me.level.level}, {me.xp} XP. <a href="/progress/">See your progress</a>
          </p>
        </div>
      </section>
      <section className="sheet stack" style={{ '--gap': '0.9rem' } as React.CSSProperties}>
        <h2>Your picture</h2>
        <p className="note">
          {me.avatar ? 'Only you see it. It is shown in the corner of every page.' : 'Add one and it takes the place of your initial in the corner of every page. Only you see it.'} The middle of
          the picture is used, cut square.
        </p>
        <input ref={chooser} type="file" accept={PICTURE_TYPES} hidden onChange={(event) => void keep(event.target.files?.[0])} />
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="button" type="button" disabled={busy !== null} onClick={() => chooser.current?.click()}>
            {busy === 'keeping' ? <i className="waiting" /> : null}
            {me.avatar ? 'Change picture' : 'Choose a picture'}
          </button>
          {me.avatar && (
            <button className="button quiet" type="button" disabled={busy !== null} onClick={() => void remove()}>
              {busy === 'removing' ? <i className="waiting" /> : null}
              Remove it
            </button>
          )}
        </div>
        {error && (
          <p className="said" data-tone="bad" role="alert">
            {error}
          </p>
        )}
      </section>
    </main>
  );
}
