import type { Me } from '@pooplessons/lessons';
import { useEffect, useRef, useState } from 'react';
import { logOut } from '../client/logout';
import { IN_APP, onWebsite } from '../client/server';
import { focusTopic, START } from '../client/start';
import { useMe } from '../client/useMe';
import { Avatar } from './Avatar';
import { CartButton, CartDrawer } from './CartDrawer';
import { LookButton } from './LookButton';

export type PageName = 'home' | 'dashboard' | 'courses' | 'course' | 'learn' | 'review' | 'progress' | 'profile' | 'settings' | 'admin' | 'login' | 'account' | 'shop' | 'product' | 'feedback' | 'about' | 'policies' | 'missing' | 'pricing';

/**
 * A visitor's links. On a wide screen they stand in a row. On a phone there is no room for them beside the name
 * and the bag, so they are folded behind a button of three lines and drop down from it as a short list.
 */
function VisitorLinks({ page }: { page: PageName }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  // The same page makes an account and logs in. "Log in" is underlined only when logging in is what it is showing.
  const makingAccount = page === 'login' && new URLSearchParams(window.location.search).has('new');
  const here = (name: PageName) => (page === name && !(name === 'login' && makingAccount) ? 'page' : undefined);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="visitor-menu" ref={menu} data-open={open}>
      <button type="button" className="burger" aria-expanded={open} aria-controls="visitor-links" aria-label="Menu" onClick={() => setOpen((was) => !was)}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
          {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M9 17h11" />}
        </svg>
      </button>
      <nav aria-label="Main" id="visitor-links">
        <a href={onWebsite('/about/')} aria-current={here('about')}>
          About
        </a>
        {!IN_APP && (
          <a href="/shop/" aria-current={here('shop')}>
            Shop
          </a>
        )}
        {/* What it costs, and the way to pay, in plain sight. Not in the phone apps, where nothing is sold. */}
        {!IN_APP && (
          <a href="/pricing/" aria-current={here('pricing')}>
            Pricing
          </a>
        )}
        <a href="/login/" aria-current={here('login')}>
          Log in
        </a>
        {/* It says what pressing it does, and promises no new screen: it leads to the box where a topic is typed. On the
            front page that box is right there, so it is gone to without leaving the page or losing what is typed. */}
        <a
          className="button sunny get-started"
          href={`/${START}`}
          onClick={(event) => {
            if (!focusTopic()) return;
            event.preventDefault();
            setOpen(false);
          }}
        >
          Pick a topic
        </a>
      </nav>
    </div>
  );
}

/** The pages a visitor can see. Every other page is only for somebody logged in. */
const OPEN: readonly PageName[] = ['home', 'login', 'account', 'shop', 'product', 'about', 'policies', 'pricing', 'missing'];

/**
 * Somebody's picture in the corner, and under it the places that are theirs.
 * It opens when pressed, and for a mouse when pointed at; it shuts on a press
 * anywhere else or on Escape.
 */
function AccountMenu({ me, page }: { me: Me; page: PageName }) {
  const [open, setOpen] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const here = (name: PageName) => (page === name ? 'page' : undefined);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      // Focus inside the menu would keep it showing for a mouse user, so it goes too.
      (document.activeElement as HTMLElement | null)?.blur();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <div className="account-menu" ref={menu} data-open={open}>
      <button type="button" className="avatar-button" aria-haspopup="true" aria-expanded={open} aria-label={`${me.name}: your account`} onClick={() => setOpen((was) => !was)}>
        <Avatar me={me} />
      </button>
      <div className="menu-list">
        <div className="menu-sheet">
        <p className="menu-who">{me.name}</p>
        <a href="/dashboard/" aria-current={here('dashboard')}>
          Dashboard
        </a>
        {me.guest && !IN_APP && (
          // A guest has no account to log out of or to name: the way to one comes first.
          <>
            <a href="/login/?keep=1">Keep my progress</a>
            <a href="/login/">Log in</a>
          </>
        )}
        <a href="/profile/" aria-current={here('profile')} hidden={me.guest}>
          Profile
        </a>
        {/* Account is theirs as a person: the plan, logging out, deleting it. Settings is how the lessons are written. */}
        <a href="/account/" aria-current={here('account')}>
          Account
        </a>
        <a href="/settings/" aria-current={here('settings')}>
          Settings
        </a>
        {/* The way to Pro, for an account that is not on it, once it is on sale. Never in the phone apps, where nothing is sold. */}
        {me.tier === 'free' && me.billingOpen && !IN_APP && <a href="/pricing/">Go Pro</a>}
        {me.admin && (
          <>
            <a href="/admin/" aria-current={here('admin')}>
              Admin
            </a>
            <a href="/feedback/" aria-current={here('feedback')}>
              Lesson feedback
            </a>
          </>
        )}
        <button type="button" onClick={() => void logOut()} hidden={me.guest}>
          Log out
        </button>
        </div>
      </div>
    </div>
  );
}

/** The top of every page: the name, where to go, and the lock that shows whether today is done. */
export function Masthead({ me, page }: { me: Me | null | undefined; page: PageName }) {
  const here = (name: PageName) => (page === name ? 'page' : undefined);
  // The top of the page is the same thing logged in or out: the name on its roll, and plain links. Logged in, the
  // roll is a little smaller, the links are the places to learn, and the picture stands where "Pick a topic" did.
  if (me) {
    return (
      <header className="wrap-wide masthead in" data-page={page}>
        {/* The name leads home, and home for somebody logged in is their dashboard. A guest's is the front page, as
            it was before they began: they cannot log out to get back to it, and their dashboard is in the menu. */}
        <a className="roll-logo" href={me.guest ? '/' : '/dashboard/'} aria-label={me.guest ? 'Poop Lessons home' : 'Poop Lessons: your dashboard'}>
          <img src="/brand/logo.svg?v=4" alt="Poop Lessons" width={200} height={67} />
        </a>
        <nav aria-label="Main">
          <a href="/courses/" aria-current={here('courses')}>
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
        </nav>
        {/* How the page looks is for everybody, in the apps as well. */}
        <LookButton />
        {/* The cart is the shop's, and there is no shop inside the phone apps. */}
        {!IN_APP && <CartButton />}
        <AccountMenu me={me} page={page} />
        {!IN_APP && <CartDrawer />}
      </header>
    );
  }
  // Until it is known who is here, the roll is kept out of sight: it is a different size for a visitor and for
  // somebody logged in, and it should arrive at the right one and not change size in front of them. A page that is
  // only for somebody logged in already takes that shape while it waits, so nothing moves when the answer comes.
  const waiting = me === undefined;
  const shape = waiting ? (OPEN.includes(page) ? ' checking' : ' in checking') : '';
  return (
    <header className={`wrap-wide masthead${shape}`} data-page={page}>
      <a className="roll-logo" href="/" aria-label="Poop Lessons home">
        <img src="/brand/logo.svg?v=4" alt="Poop Lessons" width={200} height={67} />
      </a>
      {me === null && <VisitorLinks page={page} />}
      {me === null && <LookButton />}
      {me === null && !IN_APP && <CartButton />}
      {me === null && !IN_APP && <CartDrawer />}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap-wide footer-in">
        <a href={onWebsite('/about/')}>About</a>
        {!IN_APP && <a href="/shop/">Shop</a>}
        {!IN_APP && <a href="/pricing/">Pricing</a>}
        <a href={onWebsite('/policies/')}>Policies</a>
        <span className="small-print">AI-generated lessons. Stay curious and verify important facts.</span>
      </div>
    </footer>
  );
}

/**
 * The top of a page that is otherwise plain words, such as About and Policies: the same masthead as everywhere
 * else, for whoever is here. It asks who that is for itself, since such a page has nothing else that would.
 */
export function PageMasthead({ page }: { page: PageName }) {
  const { me } = useMe();
  // Said once it is up, as the app says it on its own pages: the layout loads a page again if nothing ever does.
  useEffect(() => {
    document.documentElement.dataset.app = 'up';
  }, []);
  return <Masthead me={me} page={page} />;
}
