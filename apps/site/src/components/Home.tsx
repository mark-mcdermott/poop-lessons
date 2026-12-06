import { pickStarters, type Starter, type StarterIcon } from '@pooplessons/lessons';
import { useEffect, useState, type ReactNode } from 'react';
import { MOTTO } from '../brand';
import { useKept } from '../client/kept';
import type { Account } from '../client/useMe';
import { Cheer } from './Mascot';
import { PENDING, StartCourse } from './StartCourse';

/** The motto in two parts: all but its last word, and the last word, which gets the highlighter. */
const words = MOTTO.split(' ');
const [mottoStart, mottoEnd] = [words.slice(0, -1).join(' '), words.at(-1)];

/** The little pictures on the suggestions: ink line, a touch of yellow. One for each kind of topic. */
function TopicIcon({ name }: { name: StarterIcon }) {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const gold = { ...line, fill: 'var(--color-yellow)' } as const;
  const ink = { fill: 'currentColor' } as const;
  const drawn: Record<StarterIcon, ReactNode> = {
    headphones: (
      <>
        <path {...line} d="M6 20v-4a10 10 0 0 1 20 0v4" />
        <rect {...gold} x="4" y="18" width="6" height="9" rx="2.5" />
        <rect {...gold} x="22" y="18" width="6" height="9" rx="2.5" />
      </>
    ),
    wave: (
      <>
        <rect {...gold} x="4" y="6" width="24" height="20" rx="4" />
        <path {...line} d="M7 16c2.2-7 4.4-7 6.5 0s4.3 7 6.5 0 3.3-5 5-2" />
      </>
    ),
    crown: (
      <>
        <path {...gold} d="M5 23 4 10l7 6 5-9 5 9 7-6-1 13z" />
        <path {...line} d="M6 27h20" />
      </>
    ),
    // A temple front: a beam, three pillars, a step.
    column: (
      <>
        <path {...gold} d="M16 4 4 11h24z" />
        <path {...gold} d="M7 14h4v10H7zM14 14h4v10h-4zM21 14h4v10h-4z" />
        <path {...line} d="M4 28h24" />
      </>
    ),
    globe: (
      <>
        <circle {...gold} cx="16" cy="16" r="11.5" />
        <path {...line} d="M4.5 16h23M16 4.5c-6 6-6 17 0 23M16 4.5c6 6 6 17 0 23" />
      </>
    ),
    chip: (
      <>
        <rect {...gold} x="8" y="8" width="16" height="16" rx="3" />
        <rect {...line} x="13" y="13" width="6" height="6" rx="1" />
        <path {...line} d="M12 4v4M20 4v4M12 24v4M20 24v4M4 12h4M4 20h4M24 12h4M24 20h4" />
      </>
    ),
    code: (
      <>
        <rect {...gold} x="3" y="6" width="26" height="20" rx="4" />
        <path {...line} d="M12 12l-4 4 4 4M20 12l4 4-4 4M17.5 11l-3 10" />
      </>
    ),
    planet: (
      <>
        <circle {...gold} cx="16" cy="16" r="8" />
        <path {...line} d="M8.6 19.2C5 21.3 3 23.2 3.6 24.3c1 1.7 7.3-.3 14.2-4.300S29.4 11.4 28.4 9.700c-.6-1.1-3.3-.7-6.9.7" />
      </>
    ),
    flask: (
      <>
        <path {...gold} d="M13 4v9L6.5 24.500A2.3 2.3 0 0 0 8.5 28h15a2.3 2.3 0 0 0 2-3.500L19 13V4" />
        <path {...line} d="M11 4h10M10 20h12" />
      </>
    ),
    atom: (
      <>
        <ellipse {...line} cx="16" cy="16" rx="13" ry="5" />
        <ellipse {...line} cx="16" cy="16" rx="13" ry="5" transform="rotate(60 16 16)" />
        <ellipse {...line} cx="16" cy="16" rx="13" ry="5" transform="rotate(120 16 16)" />
        <circle {...gold} cx="16" cy="16" r="2.8" />
      </>
    ),
    leaf: (
      <>
        <path {...gold} d="M6 26C6 12 14 5 27 5c0 13-7 21-21 21z" />
        <path {...line} d="M6 26 19 13" />
      </>
    ),
    heart: <path {...gold} d="M16 27S4 20 4 11.500A6.5 6.5 0 0 1 16 8a6.5 6.5 0 0 1 12 3.500C28 20 16 27 16 27z" />,
    bulb: (
      <>
        <path {...gold} d="M16 4a9 9 0 0 0-5 16.500V23h10v-2.500A9 9 0 0 0 16 4z" />
        <path {...line} d="M12 27h8M16 23v-6" />
      </>
    ),
    coin: (
      <>
        <circle {...gold} cx="16" cy="16" r="11.5" />
        <path {...line} d="M19.5 12.800c-.7-1.2-2-1.9-3.5-1.9-2 0-3.5 1-3.5 2.6 0 3.5 7 1.7 7 5.2 0 1.6-1.5 2.6-3.5 2.6-1.6 0-2.9-.7-3.6-1.900M16 8.500v15" />
      </>
    ),
    pot: (
      <>
        <path {...gold} d="M6 14h20v8a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4z" />
        <path {...line} d="M3 14h26M12 9c0-2 2-2 2-4M18 9c0-2 2-2 2-4" />
      </>
    ),
    brush: (
      <>
        <path {...gold} d="M14.5 17.500c-4-.5-6.5 2-6.5 5 0 2-1.5 3.5-4 4 5 2 13 .5 13-5.500a3.5 3.5 0 0 0-2.5-3.500z" />
        <path {...line} d="M27.5 4.5 15 17l2 2L28 6z" />
      </>
    ),
    pen: (
      <>
        <path {...gold} d="M5 27l2-8L21 5l6 6-14 14z" />
        <path {...line} d="M17 9l6 6" />
      </>
    ),
    camera: (
      <>
        <path {...gold} d="M7 10h3l2-4h8l2 4h3a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V13a3 3 0 0 1 3-3z" />
        <circle {...line} cx="16" cy="17.5" r="4.5" />
      </>
    ),
    hammer: (
      <>
        <path {...line} d="M14 13v15" strokeWidth={3.5} />
        <path {...gold} d="M5 6h14l7 4v3H5z" />
      </>
    ),
    gear: (
      <>
        <path {...line} d="M16 3v5M16 24v5M3 16h5M24 16h5M6.8 6.800l3.5 3.500M21.7 21.700l3.5 3.500M6.8 25.200l3.5-3.500M21.7 10.300l3.5-3.5" strokeWidth={3} />
        <circle {...gold} cx="16" cy="16" r="8" />
        <circle {...line} cx="16" cy="16" r="2.8" />
      </>
    ),
    ball: (
      <>
        <circle {...gold} cx="16" cy="16" r="11.5" />
        <path {...line} d="M4.5 16h23M16 4.500v23M8 7.800c3.5 4.5 3.5 12 0 16.400M24 7.800c-3.5 4.5-3.5 12 0 16.4" />
      </>
    ),
    paw: (
      <>
        <path {...gold} d="M16 15.500c-4.5 0-8 4-8 7.500s3 4 8 4 8-.5 8-4-3.5-7.5-8-7.500z" />
        <circle {...gold} cx="6.5" cy="13" r="2.6" />
        <circle {...gold} cx="12.3" cy="7.3" r="2.6" />
        <circle {...gold} cx="19.7" cy="7.3" r="2.6" />
        <circle {...gold} cx="25.5" cy="13" r="2.6" />
      </>
    ),
    scales: (
      <>
        <path {...line} d="M16 5v22M10 27h12M6 9h20" />
        <path {...gold} d="M2 19l4-10 4 10a4 4 0 0 1-8 0zM22 19l4-10 4 10a4 4 0 0 1-8 0z" />
      </>
    ),
    chart: (
      <>
        <path {...gold} d="M5 17h5v10H5zM13.5 8h5v19h-5zM22 13h5v14h-5z" />
        <path {...line} d="M3 27h26" />
      </>
    ),
    bolt: <path {...gold} d="M18 3 6 18h8l-2 11 14-16h-8z" />,
    drop: (
      <>
        <path {...gold} d="M16 4s9 10 9 16a9 9 0 0 1-18 0c0-6 9-16 9-16z" />
        <path {...line} d="M12 20.500a4 4 0 0 0 3 3.5" />
      </>
    ),
    mountain: (
      <>
        <path {...gold} d="M2 27 12 8l6 10 3-5 9 14z" />
        <path {...line} d="M9 13.700l3 2.3 3-2.3" />
      </>
    ),
    dice: (
      <>
        <rect {...gold} x="5" y="5" width="22" height="22" rx="5" />
        <circle {...ink} cx="11" cy="11" r="1.8" />
        <circle {...ink} cx="21" cy="11" r="1.8" />
        <circle {...ink} cx="16" cy="16" r="1.8" />
        <circle {...ink} cx="11" cy="21" r="1.8" />
        <circle {...ink} cx="21" cy="21" r="1.8" />
      </>
    ),
    cup: (
      <>
        <path {...gold} d="M6 12h16v7a7 7 0 0 1-7 7h-2a7 7 0 0 1-7-7z" />
        <path {...line} d="M22 14h2.500a3.3 3.3 0 0 1 0 6.600H22M4 29h20M11 8c0-2 2-2 2-4M17 8c0-2 2-2 2-4" />
      </>
    ),
    speech: (
      <>
        <path {...gold} d="M5 5h22a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H16l-7 6v-6H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z" />
        <path {...line} d="M9 11h14M9 16h9" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      {drawn[name]}
    </svg>
  );
}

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
 * visitors. Somebody logged in belongs on their dashboard and is sent there,
 * unless they are part way through starting a course from here.
 */
export function Home(account: Account) {
  const { me } = account;
  const [picked, setPicked] = useState<{ topic: string; turn: number }>();
  // Drawn once for this visit to the page: they do not change under somebody who is reading them.
  const [tries] = useState(drawTries);
  // Whether somebody may begin with no account, for saying so under the box.
  const { data: guests } = useKept<{ open: boolean }>('/api/guest');

  useEffect(() => {
    if (me && !window.localStorage.getItem(PENDING)) window.location.replace('/dashboard/');
  }, [me]);

  return (
    <main className="wrap-wide stack" style={{ '--gap': '4rem' } as React.CSSProperties}>
      <section className="hero">
        <svg className="blob" viewBox="0 0 1128 589" preserveAspectRatio="none" aria-hidden="true">
          {/* A peanut lying on its side, drawn by Mark: a round left end, a waist where the top dips and the bottom lifts, and a bigger right end. */}
          <path d="M0 336C0 251 67 177 153 157C186 149 202 119 245 83C309 30 371 2 439 2C535 2 607 72 696 72C759 72 794 46 856 46C1004 46 1127 166 1127 310C1127 465 982 582 836 582C766 582 702 558 638 558C578 558 532 587 449 587C366 587 301 552 223 513C190 496 169 488 147 488C65 475 0 419 0 336Z" />
        </svg>
        <img className="professor" src="/brand/professor-poo.webp?v=2" width={725} height={900} alt="Professor Poo, a cheerful poop in glasses and a varsity sweater, holding a book" />
        <div className="hero-words">
          <h1 className="hero-motto">
            {mottoStart} <span className="stroke">{mottoEnd}</span>
            <Cheer />
          </h1>
          <p className="hero-line">Learn anything, one sitting at a time.</p>
          <p className="hero-copy">Pick any topic. Professor Poo turns it into bite-sized lessons and quizzes you can finish in about three minutes.</p>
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
