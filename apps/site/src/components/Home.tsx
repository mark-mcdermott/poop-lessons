import { useEffect } from 'react';
import { MOTTO } from '../brand';
import type { Account } from '../client/useMe';
import { PENDING, StartCourse } from './StartCourse';

/** The motto in two parts: its first word, and the rest, which gets the highlighter. */
const [mottoStart, mottoEnd] = [MOTTO.split(' ')[0], MOTTO.split(' ').slice(1).join(' ')];

/**
 * The front page: who this is, and the box a topic goes in. It is for
 * visitors. Somebody logged in belongs on their dashboard and is sent there,
 * unless they are part way through starting a course from here.
 */
export function Home(account: Account) {
  const { me } = account;

  useEffect(() => {
    if (me && !window.localStorage.getItem(PENDING)) window.location.replace('/dashboard/');
  }, [me]);

  return (
    <main className="wrap stack" style={{ '--gap': '4.5rem' } as React.CSSProperties}>
      <section className="hero">
        <p className="hero-title">Poop Lessons</p>
        <img className="professor" src="/brand/professor-poo.webp?v=2" width={725} height={900} alt="Professor Poo, a cheerful poop in glasses and a varsity sweater, holding a book" />
        <div className="scroll">
          <img src="/brand/scroll.webp" width={2087} height={674} alt="" />
          <p>
            <span>
              {mottoStart} <span className="stroke">{mottoEnd}</span>
            </span>
          </p>
        </div>
        <div className="hero-words">
          <h1 className="hero-line">Learn anything, one sitting at a time.</h1>
          <p className="hero-copy">
            Pick any topic. Professor Poo turns it into bite-sized lessons and quizzes you can finish in about three minutes.
          </p>
        </div>
      </section>

      <StartCourse {...account} />
    </main>
  );
}
