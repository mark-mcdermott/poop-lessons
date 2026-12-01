import type { Me } from '@pooplessons/lessons';
import { useCart } from '../client/cart';
import { IN_APP, onWebsite } from '../client/server';

export type PageName = 'home' | 'course' | 'learn' | 'review' | 'progress' | 'account' | 'shop';

function streakWords(me: Me): string {
  if (me.streak === 0) return 'No streak yet';
  return `${me.streak} ${me.streak === 1 ? 'day' : 'days'} regular`;
}

/** The top of every page: the name, where to go, and the lock that shows whether today is done. */
export function Masthead({ me, page }: { me: Me | null | undefined; page: PageName }) {
  const here = (name: PageName) => (page === name ? 'page' : undefined);
  const inCart = useCart().reduce((sum, line) => sum + line.quantity, 0);
  const cartCount = inCart > 0 && (
    <span className="count" title={`${inCart} in your cart`}>
      {inCart}
    </span>
  );
  return (
    <header className="wrap-wide masthead" data-page={page}>
      <a className="brand" href="/">
        Poop Lessons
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
                {cartCount}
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
                {cartCount}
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
      <a href={onWebsite('/about/')}>About</a>
      {!IN_APP && <a href="/shop/">Shop</a>}
      <a href={onWebsite('/policies/')}>Policies</a>
      <span className="small-print">
        <span>AI-generated lessons.</span>
        <span>Stay curious and verify important facts.</span>
      </span>
    </footer>
  );
}
