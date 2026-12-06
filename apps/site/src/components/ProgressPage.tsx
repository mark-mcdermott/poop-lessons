import type { Progress } from '@pooplessons/lessons';
import { said } from '../client/api';
import { FEWEST, slotsOf, type Slot } from '../client/days';
import { useKept } from '../client/kept';
import type { Account } from '../client/useMe';

/** A day with this many lessons or fewer is drawn as that many bricks; more than this and it is one tall bar. */
const BRICKS = 6;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** A day's name under its column: "Today", or the weekday, which a narrow chart cuts to its first letter. */
function DayName({ slot }: { slot: Slot }) {
  const name = slot.today ? 'Today' : (WEEKDAYS[new Date(`${slot.day}T00:00:00Z`).getUTCDay()] ?? '');
  return (
    <span className="days-name" data-short={slot.today ? name : name.slice(0, 1)}>
      <span>{name}</span>
    </span>
  );
}

/** The lessons of the last days as a chart: a column a day, a brick a lesson. */
function Days({ progress, settling }: { progress: Progress; settling: boolean }) {
  const slots = slotsOf(progress.days, progress.firstDay);
  const shown = slots.filter((slot) => !slot.ahead);
  const most = Math.max(1, ...shown.map((slot) => slot.lessons));
  const lessons = shown.reduce((sum, slot) => sum + slot.lessons, 0);
  const active = shown.filter((slot) => slot.lessons > 0).length;
  const bricks = most <= BRICKS;
  const title = lessons === 0 ? 'Your first week' : shown.length <= FEWEST ? (slots.some((slot) => slot.ahead) ? 'Your first week' : 'The last week') : shown.length < 14 ? `The last ${shown.length} days` : 'The last two weeks';
  const sum =
    lessons === 0
      ? 'Nothing here yet. Finish a lesson and today gets its first brick.'
      : `${lessons} ${lessons === 1 ? 'lesson' : 'lessons'} on ${active} ${active === 1 ? 'day' : 'days'}. ${bricks ? 'A brick is a lesson.' : 'A taller bar is a day with more lessons.'}`;

  // In somebody's first days a chart with nothing on it is not shown: it arrives with their first brick.
  if (lessons === 0 && settling) return null;

  return (
    <section className="sheet stack">
      <h2>{title}</h2>
      <ol className="days" data-kind={bricks ? 'bricks' : 'bars'} data-many={slots.length > 9} style={{ '--days': slots.length, '--rows': bricks ? Math.max(3, most) : 1 } as React.CSSProperties} aria-label={`Lessons finished each day: ${shown.map((slot) => slot.lessons).join(', ')}`}>
        {slots.map((slot) => (
          <li key={slot.day} data-ahead={slot.ahead} data-today={slot.today} data-on={slot.lessons > 0} title={slot.ahead ? undefined : `${slot.day}: ${slot.lessons}`}>
            <span className="days-count">{slot.lessons > 0 ? slot.lessons : ''}</span>
            <span className="days-stack" aria-hidden="true">
              {bricks ? (
                slot.lessons > 0 ? (
                  Array.from({ length: slot.lessons }, (_, index) => <i key={index} />)
                ) : (
                  <i className="days-none" />
                )
              ) : (
                <i className={slot.lessons > 0 ? undefined : 'days-none'} style={slot.lessons > 0 ? { height: `${Math.max(0.6, (slot.lessons / most) * 6)}rem` } : undefined} />
              )}
            </span>
            <DayName slot={slot} />
          </li>
        ))}
      </ol>
      <p className="note">{sum}</p>
    </section>
  );
}

/** What has been learned so far: level, streak, the last days and the badges. */
export function ProgressPage({ me }: Account) {
  const { data: progress, error } = useKept<Progress>(me ? '/api/progress' : null);

  if (error && !progress) {
    return (
      <main className="wrap">
        <p className="sheet">{said(error)}</p>
      </main>
    );
  }
  if (!progress) return <main className="wrap" aria-busy="true" />;

  const { level } = progress.me;
  const earned = progress.badges.filter((badge) => badge.status === 'earned').length;
  // In somebody's first days only what they have is shown: no noughts, and no badges they have yet to earn.
  const { settling } = progress.me;
  const facts = [
    { name: 'Streak', value: progress.me.streak, said: `${progress.me.streak} ${progress.me.streak === 1 ? 'day' : 'days'}` },
    { name: 'Longest streak', value: progress.me.bestStreak, said: `${progress.me.bestStreak} ${progress.me.bestStreak === 1 ? 'day' : 'days'}` },
    { name: 'Lessons finished', value: progress.lessonsCompleted, said: String(progress.lessonsCompleted) },
    { name: 'Courses finished', value: progress.coursesCompleted, said: String(progress.coursesCompleted) },
    { name: 'Answers right', value: progress.accuracyPct ?? 0, said: progress.accuracyPct === null ? 'None yet' : `${progress.accuracyPct}%` },
  ].filter(({ name, value }) => !(settling && (value === 0 || (name === 'Answers right' && progress.accuracyPct === null))));
  const badges = settling ? progress.badges.filter((badge) => badge.status === 'earned') : progress.badges;

  return (
    <main className="wrap-wide stack" style={{ '--gap': '1.75rem' } as React.CSSProperties}>
      <header className="page-head">
        <h1>Progress</h1>
        <p>How it is going, one sitting at a time.</p>
      </header>
      <section className="sheet stack" style={{ '--gap': '1.25rem' } as React.CSSProperties}>
        <div className="stack" style={{ '--gap': '0.5rem' } as React.CSSProperties}>
          <h2>Level {level.level}</h2>
          <div className="meter" role="img" aria-label={`${level.levelPct}% of the way to level ${level.level + 1}`}>
            <i style={{ width: `${level.levelPct}%` }} />
          </div>
          <p className="note">
            {progress.me.xp} XP. {level.xpToNext} more for level {level.level + 1}.
          </p>
        </div>
        {facts.length > 0 && (
          <dl className="facts">
            {facts.map(({ name, said: value }) => (
              <div key={name}>
                <dt>{name}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <Days progress={progress} settling={settling} />

      <section className="sheet stack">
        <h2>{settling ? 'Badges' : `Badges, ${earned} of ${progress.badges.length}`}</h2>
        <ul className="badge-list">
          {badges.map((badge) => (
            <li key={badge.slug} className="badge" data-status={badge.status}>
              <img src={`/badges/${badge.slug}.webp`} width={256} height={256} alt="" loading="lazy" />
              <div>
                <strong>{badge.name}</strong>
                {badge.description}
                {badge.status === 'earned' ? (
                  <div className="note">Earned</div>
                ) : (
                  <div className="note">
                    {badge.current} of {badge.target}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ul>
        {settling && badges.length < progress.badges.length && <p className="note">There are {progress.badges.length - badges.length} more to earn as you go.</p>}
      </section>
    </main>
  );
}
