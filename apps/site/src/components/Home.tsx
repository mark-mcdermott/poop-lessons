import { useEffect, useState } from 'react';
import { MOTTO } from '../brand';
import type { Account } from '../client/useMe';
import { Cheer } from './Mascot';
import { PENDING, StartCourse } from './StartCourse';

/** The motto in two parts: all but its last word, and the last word, which gets the highlighter. */
const words = MOTTO.split(' ');
const [mottoStart, mottoEnd] = [words.slice(0, -1).join(' '), words.at(-1)];

/** Topics to show off what can be asked for, each with a little picture. */
const TRIES = [
  { topic: 'History of hip-hop', icon: 'headphones' },
  { topic: 'Jazz theory', icon: 'notes' },
  { topic: 'Synthesis and sound design', icon: 'wave' },
  { topic: 'The French Revolution', icon: 'crown' },
  { topic: 'Spanish conjugations', icon: 'globe' },
  { topic: 'AI side hustles', icon: 'chip' },
] as const;

type IconName = (typeof TRIES)[number]['icon'];

/** The little pictures on the suggestions: ink line, a touch of yellow. */
function TopicIcon({ name }: { name: IconName }) {
  const line = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const gold = { ...line, fill: 'var(--color-yellow)' } as const;
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true">
      {name === 'headphones' && (
        <>
          <path {...line} d="M6 20v-4a10 10 0 0 1 20 0v4" />
          <rect {...gold} x="4" y="18" width="6" height="9" rx="2.5" />
          <rect {...gold} x="22" y="18" width="6" height="9" rx="2.5" />
        </>
      )}
      {name === 'notes' && (
        <>
          <path {...line} d="M12 23V8l14-3v15" />
          <path {...line} d="M12 13l14-3" />
          <ellipse {...gold} cx="8.5" cy="23.5" rx="3.8" ry="3.2" />
          <ellipse {...gold} cx="22.5" cy="20.5" rx="3.8" ry="3.2" />
        </>
      )}
      {name === 'wave' && (
        <>
          <rect {...gold} x="4" y="6" width="24" height="20" rx="4" />
          <path {...line} d="M7 16c2.2-7 4.4-7 6.5 0s4.3 7 6.5 0 3.3-5 5-2" />
        </>
      )}
      {name === 'crown' && (
        <>
          <path {...gold} d="M5 23 4 10l7 6 5-9 5 9 7-6-1 13z" />
          <path {...line} d="M6 27h20" />
        </>
      )}
      {name === 'globe' && (
        <>
          <circle {...gold} cx="16" cy="16" r="11.5" />
          <path {...line} d="M4.5 16h23M16 4.5c-6 6-6 17 0 23M16 4.5c6 6 6 17 0 23" />
        </>
      )}
      {name === 'chip' && (
        <>
          <rect {...gold} x="8" y="8" width="16" height="16" rx="3" />
          <rect {...line} x="13" y="13" width="6" height="6" rx="1" />
          <path {...line} d="M12 4v4M20 4v4M12 24v4M20 24v4M4 12h4M4 20h4M24 12h4M24 20h4" />
        </>
      )}
    </svg>
  );
}

/**
 * The front page: who this is, and the box a topic goes in. It is for
 * visitors. Somebody logged in belongs on their dashboard and is sent there,
 * unless they are part way through starting a course from here.
 */
export function Home(account: Account) {
  const { me } = account;
  const [picked, setPicked] = useState<{ topic: string; turn: number }>();

  useEffect(() => {
    if (me && !window.localStorage.getItem(PENDING)) window.location.replace('/dashboard/');
  }, [me]);

  return (
    <main className="wrap-wide stack" style={{ '--gap': '4rem' } as React.CSSProperties}>
      <section className="hero">
        <svg className="blob" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          {/* A peanut lying on its side, as in the drawing: a waist where the top dips and the bottom lifts in the middle, and a left end that is a half circle, joined to the body by a soft turn above and below. */}
          <path d="M-4 50C-4 46.68 -3.59 43.11 -2.86 40.05C-2.13 36.99 -0.97 33.96 0.38 31.62C1.73 29.27 3.46 27.25 5.23 25.98C6.99 24.71 9.29 24.48 10.95 24C12.6 23.52 13.81 24.02 15.15 23.1C16.48 22.18 17.75 20.22 18.95 18.5C20.15 16.78 21.1 14.72 22.35 12.8C23.6 10.88 24.67 8.27 26.45 7C28.22 5.73 29.07 4.2 33 5.2C36.93 6.2 43.83 12.7 50 13C56.17 13.3 63.75 7.67 70 7C76.25 6.33 83.12 5.5 87.5 9C91.88 12.5 94.17 21.17 96.25 28C98.33 34.83 100 42.33 100 50C100 57.67 98.33 66.92 96.25 74C94.17 81.08 91.54 88 87.5 92.5C83.46 97 77.92 100.92 72 101C66.08 101.08 58.54 93.83 52 93C45.46 92.17 37.05 95.81 32.75 96.05C28.45 96.29 27.95 95.76 26.2 94.45C24.44 93.14 23.4 90.36 22.2 88.2C20.99 86.04 20.12 83.38 18.95 81.5C17.77 79.62 16.48 77.82 15.15 76.9C13.81 75.98 12.6 76.48 10.95 76C9.29 75.52 6.99 75.29 5.23 74.02C3.46 72.75 1.73 70.73 0.38 68.38C-0.97 66.04 -2.13 63.01 -2.86 59.95C-3.59 56.89 -4 53.32 -4 50Z" />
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
            {/* Not true yet: a course still asks for an account. It is in place, and hidden in the stylesheet, for the day it is. */}
            <li className="not-yet">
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
          {TRIES.map(({ topic, icon }) => (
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
