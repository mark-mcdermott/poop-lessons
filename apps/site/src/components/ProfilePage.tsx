import type { Account } from '../client/useMe';
import { Avatar } from './Avatar';

/** Who somebody is here: their picture, their name and the address they log in with. */
export function ProfilePage({ me }: Account) {
  if (!me) return null;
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
      <p className="note slip">Changing your name and adding a picture are on the way.</p>
    </main>
  );
}
