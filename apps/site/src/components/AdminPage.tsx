import { useEffect } from 'react';
import type { Account } from '../client/useMe';
import { GuestLimitsForm, MovePurchaseForm } from './GuestLimitsForm';
import { SampleCoursesForm } from './SampleCoursesForm';

/**
 * What whoever runs the site can see and set. Nobody else is shown it: they
 * are sent to their dashboard, and the server refuses them what is behind it
 * in any case.
 */
export function AdminPage({ me }: Account) {
  const stranger = Boolean(me && !me.admin);
  useEffect(() => {
    if (stranger) window.location.replace('/dashboard/');
  }, [stranger]);

  if (!me?.admin) return <main className="wrap" aria-busy="true" />;

  return (
    <main className="wrap stack" style={{ '--gap': '1.5rem' } as React.CSSProperties}>
      <div>
        <h1 className="page-title" style={{ fontSize: 'clamp(2rem, 7vw, 3rem)' }}>Admin</h1>
        <p>Only you see this.</p>
      </div>
      <section className="sheet stack">
        <h2>Guests</h2>
        <p>What somebody may do with no account.</p>
        <GuestLimitsForm />
      </section>
      <section className="sheet stack">
        <h2>Purchases</h2>
        <MovePurchaseForm />
      </section>
      <section className="sheet stack">
        <h2>Lessons</h2>
        <p>
          What people have said about their lessons is on <a href="/feedback/">Lesson feedback</a>.
        </p>
      </section>
      <section className="sheet stack">
        <h2>Sampled courses</h2>
        <p>
          Puts the courses that <code>pnpm sample:course</code> wrote into your account, to take them here as a learner would. They are yours alone, and they count as courses under way until you remove them.
        </p>
        <SampleCoursesForm />
      </section>
    </main>
  );
}
