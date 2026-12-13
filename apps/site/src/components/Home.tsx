import { pickStarters, type Starter } from '@pooplessons/lessons';
import { useEffect, useState } from 'react';
import { MOTTO, PROFESSOR_CAPITAL } from '../brand';
import { useKept } from '../client/kept';
import type { Account } from '../client/useMe';
import { Cheer } from './Mascot';
import { PENDING, StartCourse } from './StartCourse';
import { TopicIcon } from './TopicIcon';

/** The motto in two parts: all but its last word, and the last word, which gets the highlighter. */
const words = MOTTO.split(' ');
const [mottoStart, mottoEnd] = [words.slice(0, -1).join(' '), words.at(-1)];

/** Where the six last shown are kept, for as long as the tab is open, so the next six are other ones. */
const SHOWN = 'pooplessons.tries';

/** Six topics to try, drawn afresh each time the page is loaded, and not the six that were there before. */
function drawTries(): Starter[] {
  let before: string[] = [];
  try {
    before = JSON.parse(window.sessionStorage.getItem(SHOWN) ?? '[]') as string[];
  } catch {
    // Nothing kept, or nowhere to keep it: any six will do.
  }
  const tries = pickStarters(6, Array.isArray(before) ? before : []);
  try {
    window.sessionStorage.setItem(SHOWN, JSON.stringify(tries.map(({ topic }) => topic)));
  } catch {
    // The same.
  }
  return tries;
}

/**
 * The front page: who this is, and the box a topic goes in. It is for
 * visitors, and for guests, who are visitors that have begun. Somebody logged
 * in to an account belongs on their dashboard and is sent there, unless they
 * are part way through starting a course from here.
 */
export function Home(account: Account) {
  const { me } = account;
  const [picked, setPicked] = useState<{ topic: string; turn: number }>();
  // Drawn once for this visit to the page: they do not change under somebody who is reading them.
  const [tries] = useState(drawTries);
  // Whether somebody may begin with no account, for saying so under the box.
  const { data: guests } = useKept<{ open: boolean }>('/api/guest');

  // A guest is not sent on: they have no way to log out, so being bounced off the front page every time left them
  // shut in. They can come back here as any visitor can, and their dashboard is one press away in the header.
  useEffect(() => {
    if (me && !me.guest && !window.localStorage.getItem(PENDING)) window.location.replace('/dashboard/');
  }, [me]);

  return (
    <main className="wrap-wide stack" style={{ '--gap': '4rem' } as React.CSSProperties}>
      <section className="hero">
        <svg className="blob" viewBox="0 0 1128 589" preserveAspectRatio="none" aria-hidden="true">
          {/* A peanut lying on its side, drawn by Mark: a round left end, a waist where the top dips and the bottom lifts, and a bigger right end. */}
          <path d="M0 336C0 251 67 177 153 157C186 149 202 119 245 83C309 30 371 2 439 2C535 2 607 72 696 72C759 72 794 46 856 46C1004 46 1127 166 1127 310C1127 465 982 582 836 582C766 582 702 558 638 558C578 558 532 587 449 587C366 587 301 552 223 513C190 496 169 488 147 488C65 475 0 419 0 336Z" />
        </svg>
        <img className="professor" src="/brand/professor-poo.svg" width={934} height={1267} alt={`${PROFESSOR_CAPITAL}, a cheerful poop in glasses and a varsity sweater, holding a book`} />
        <div className="hero-words">
          <h1 className="hero-motto">
            {mottoStart} <span className="stroke">{mottoEnd}</span>
            <Cheer />
          </h1>
          <p className="hero-line">Learn anything, one sitting at a time.</p>
          <p className="hero-copy">Pick any topic. {PROFESSOR_CAPITAL} turns it into bite-sized lessons and quizzes you can finish in about three minutes.</p>
          <StartCourse {...account} picked={picked} />
          <ul className="perks">
            <li>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinejoin="round" aria-hidden="true">
                <path d="M13 2 5 14h6l-1 8 9-12h-6z" />
              </svg>
              3-minute lessons
            </li>
            <li>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9" />
                <path d="M8 12.5l2.8 2.8L16.2 9.5" />
              </svg>
              <a href="/pricing/">Free to start</a>
            </li>
            {/* Shown only while it is true: when somebody may begin as a guest. Otherwise it is in place and hidden in the stylesheet. */}
            <li className={guests?.open ? undefined : 'not-yet'}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <circle cx="12" cy="8" r="4" />
                <path d="M4 21c1-5 4-7 8-7s7 2 8 7" />
              </svg>
              No account needed
            </li>
          </ul>
        </div>
      </section>

      <section className="tries-section">
        <h2 className="cheer">
          <Cheer />
          Need some inspiration?
          <Cheer />
        </h2>
        <ul className="pills" aria-label="Topics to try">
          {tries.map(({ topic, icon }) => (
            <li key={topic}>
              <button type="button" className="pill" onClick={() => setPicked((was) => ({ topic, turn: (was?.turn ?? 0) + 1 }))}>
                <TopicIcon name={icon} />
                {topic}
              </button>
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
