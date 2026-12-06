import { STARTER_TOPICS } from '@pooplessons/lessons';
import { useEffect, useState } from 'react';
import { MOTTO } from '../brand';
import { useKept } from '../client/kept';
import type { Account } from '../client/useMe';
import { Cheer } from './Mascot';
import { PENDING, StartCourse } from './StartCourse';

/** The motto in two parts: all but its last word, and the last word, which gets the highlighter. */
const words = MOTTO.split(' ');
const [mottoStart, mottoEnd] = [words.slice(0, -1).join(' '), words.at(-1)];

/** The little picture each of the starter topics has, in their order. The topics are also what a dashboard offers somebody who has studied nothing yet, so they are kept with the rest of what is suggested. */
const ICONS = ['headphones', 'hole', 'wave', 'crown', 'globe', 'chip'] as const;

type IconName = (typeof ICONS)[number];

/** Topics to show off what can be asked for, each with a little picture. */
const TRIES = STARTER_TOPICS.map((topic, at) => ({ topic, icon: ICONS[at] ?? 'chip' }));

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
      {name === 'hole' && (
        // A black hole: the dark middle, and the ring of light pulled round it.
        <>
          <ellipse {...gold} cx="16" cy="16" rx="13" ry="5.2" transform="rotate(-18 16 16)" />
          <circle cx="16" cy="16" r="5.6" fill="currentColor" stroke="currentColor" strokeWidth={2} />
          <path {...line} d="M4.2 19.4c3 2.6 9 3.4 15 1.5" />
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
