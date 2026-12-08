import { FREE_COURSE_LIMIT } from '@pooplessons/lessons';
import { useEffect, useState } from 'react';
import { useBuyPro } from '../client/buyPro';
import { guestInfo } from '../client/guest';
import { useKept } from '../client/kept';
import { IN_APP } from '../client/server';
import { START } from '../client/start';
import type { Account } from '../client/useMe';
import { costOf, type Price } from './price';

function Tick() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

/**
 * What it costs: the two plans side by side, and a button on each. Pro can be
 * bought from here by anybody, with or without an account, in one press.
 */
export function PricingPage({ me }: Account) {
  const { data: cost, fresh } = useKept<{ price: Price | null }>('/api/billing/price');
  const { buy, busy, error, needsAccount } = useBuyPro(me);
  const price = cost?.price ?? null;
  const onPro = me?.tier === 'pro';
  // Said only while it is true: whether somebody may learn, or buy, with no account is switched on and off on the Admin page.
  const [guests, setGuests] = useState({ open: false, proOpen: false });
  useEffect(() => void guestInfo().then(setGuests), []);

  // No guest could be begun here: the log in page offers an account, and Pro from it.
  useEffect(() => {
    if (needsAccount) window.location.assign('/login/?pro=1&account=1');
  }, [needsAccount]);

  return (
    <main className="wrap-wide pricing">
      <header className="editorial-head">
        <h1>Pricing</h1>
        <p>Free to learn, for as long as you like. Pro when you want more.</p>
      </header>

      <div className="plans">
        <section className="sheet plan" aria-labelledby="plan-free">
          <h2 id="plan-free">Free</h2>
          <p className="plan-price">
            <strong>$0</strong>
          </p>
          <ul>
            <li>
              <Tick />
              Every lesson, quiz and review
            </li>
            <li>
              <Tick />
              {FREE_COURSE_LIMIT} courses under way at a time
            </li>
            <li>
              <Tick />
              XP, streaks and progress kept
            </li>
            {guests.open && (
              <li>
                <Tick />
                Start without an account
              </li>
            )}
          </ul>
          {/* For a visitor, starting is choosing a topic: the same place the header's "Pick a topic" leads. */}
          <a className="button" href={me ? '/dashboard/' : `/${START}`}>
            {me ? 'Back to my courses' : 'Start learning'}
          </a>
        </section>

        <section className="sheet plan pro" aria-labelledby="plan-pro">
          <h2 id="plan-pro">Pro</h2>
          <p className="plan-price">
            {price ? (
              <>
                <strong>{costOf(price).split(' ')[0]}</strong> {costOf(price).split(' ').slice(1).join(' ')}
              </>
            ) : (
              fresh && <span className="note">Not on sale yet</span>
            )}
          </p>
          <ul>
            <li>
              <Tick />
              Everything in Free
            </li>
            <li>
              <Tick />
              As many courses as you like
            </li>
            <li>
              <Tick />
              A tutor to ask as much as you like, in every lesson
            </li>
            <li>
              <Tick />
              A stronger model writes your lessons
            </li>
          </ul>
          {onPro ? (
            <a className="button" href="/account/#plan">
              You are on Pro
            </a>
          ) : IN_APP ? (
            <p className="note">Pro is bought on the website.</p>
          ) : (
            price && (
              <button className="button sunny" type="button" disabled={busy || needsAccount} onClick={() => void buy()}>
                Go Pro →
              </button>
            )
          )}
          {error && (
            <p className="said" data-tone="bad" role="alert">
              {error}
            </p>
          )}
          {!onPro && price && !IN_APP && <p className="note">Paid on Stripe's page. Cancel whenever you like, and keep Pro until the month you paid for runs out.</p>}
        </section>
      </div>

      <section className="pricing-asked">
        <h2>Good to know</h2>
        <dl>
          {guests.proOpen && (
            <div>
              <dt>Do I need an account to pay?</dt>
              <dd>No. You can go Pro first, and we email you a link that puts it under your address.</dd>
            </div>
          )}
          <div>
            <dt>What happens if I cancel?</dt>
            <dd>You keep Pro to the end of the month you paid for. After that you are on Free, and everything you learned is still yours.</dd>
          </div>
          <div>
            <dt>What if I have more than {FREE_COURSE_LIMIT} courses when Pro ends?</dt>
            <dd>You keep them all and can finish them. You start a new one once you are back under {FREE_COURSE_LIMIT}.</dd>
          </div>
        </dl>
      </section>
    </main>
  );
}
