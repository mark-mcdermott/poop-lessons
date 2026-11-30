import type { Me } from '@pooplessons/lessons';
import { MOTTO } from '../brand';
import { IN_APP, onWebsite } from '../client/server';
import { Mascot } from './Mascot';

export type PageName = 'home' | 'course' | 'learn' | 'review' | 'progress' | 'account' | 'shop';

function streakWords(me: Me): string {
  if (me.streak === 0) return 'No streak yet';
  return `${me.streak} ${me.streak === 1 ? 'day' : 'days'} regular`;
}

/** The top of every page: the name, where to go, and the lock that shows whether today is done. */
export function Masthead({ me, page }: { me: Me | null | undefined; page: PageName }) {
  const here = (name: PageName) => (page === name ? 'page' : undefined);
  return (
    <header className="wrap-wide masthead">
      <a className="brand" href="/">
        <Mascot />
        pooplessons
      </a>
      {me ? (
        <>
          <span className="lock" data-done={me.doneToday} title={me.doneToday ? 'Done for today' : 'Nothing finished yet today'}>
            {streakWords(me)}
          </span>
          <nav aria-label="Main">
            <a href="/" aria-current={here('home')}>
              Courses
            </a>
            <a href="/review/" aria-current={here('review')}>
              Review
              {me.reviewsDue > 0 && <span className="count">{me.reviewsDue}</span>}
            </a>
            <a href="/progress/" aria-current={here('progress')}>
              Progress
            </a>
            {!IN_APP && (
              <a href="/shop/" aria-current={here('shop')}>
                Shop
              </a>
            )}
            <a href="/account/" aria-current={here('account')}>
              Account
            </a>
          </nav>
        </>
      ) : (
        me === null && (
          <nav aria-label="Main">
            <a href={onWebsite('/about/')}>About</a>
            {!IN_APP && (
              <a href="/shop/" aria-current={here('shop')}>
                Shop
              </a>
            )}
            <a href="/account/" aria-current={here('account')}>
              Log in
            </a>
          </nav>
        )
      )}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="wrap-wide footer">
      <span className="motto">{MOTTO}</span>
      <a href={onWebsite('/about/')}>About</a>
      {!IN_APP && <a href="/shop/">Shop</a>}
      <a href={onWebsite('/policies/')}>Policies</a>
      <span>Lessons are written by an AI model. It can be wrong, so check anything that matters.</span>
    </footer>
  );
}
