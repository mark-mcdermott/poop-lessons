import { FREE_COURSE_LIMIT } from '@pooplessons/lessons';
import { useState } from 'react';
import { api, said } from '../client/api';
import { beginAsGuest } from '../client/guest';
import { useKept } from '../client/kept';
import type { Account } from '../client/useMe';
import { AuthForm } from './AuthForm';
import { costOf, type Price } from './price';

/**
 * Buying Pro from outside: for somebody with no account, who need not make
 * one first. They begin as a guest and go straight to Stripe, which asks for
 * the address and the card. Where a guest cannot be begun, the way to an
 * account is offered in its place.
 */
export function GetPro({ me, refresh }: Account) {
  const { data: cost, fresh } = useKept<{ price: Price | null }>('/api/billing/price');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Set when no guest could be begun: an account is the way then. */
  const [needsAccount, setNeedsAccount] = useState(false);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      if (!me && !(await beginAsGuest('buy'))) {
        setNeedsAccount(true);
        return;
      }
      const { url } = await api.post<{ url: string }>('/api/billing/checkout');
      window.location.assign(url);
    } catch (thrown) {
      // A guest, where buying with no account is switched off: an account is the way.
      if ((thrown as { code?: string }).code === 'guest_pro_closed') setNeedsAccount(true);
      else setError(said(thrown));
    } finally {
      setBusy(false);
    }
  }

  if (needsAccount) {
    return (
      <AuthForm
        start="login"
        lead="Make an account first: give your email address and we will send a link. Once you are in, Go Pro is in the menu."
        onSignedIn={() => {
          void refresh();
          window.location.assign('/settings/#plan');
        }}
      />
    );
  }

  return (
    <div className="stack">
      <h2>Poop Lessons Pro</h2>
      <p>
        Every lesson, quiz and review is free, with {FREE_COURSE_LIMIT} courses under way at a time. Pro takes the limit off,
        has a stronger model write your lessons, and adds a tutor you can ask about the part of a lesson you are on.
      </p>
      {cost?.price ? (
        <>
          <p>
            <strong>Pro is {costOf(cost.price)}.</strong> You can cancel whenever you like.
          </p>
          <div>
            <button className="button sunny" type="button" disabled={busy} onClick={() => void buy()}>
              Go Pro
            </button>
          </div>
          <p className="note">
            No account needed first. You pay on Stripe's page, and we email you a link that puts Pro under your address.
          </p>
        </>
      ) : (
        fresh && <p className="note">Pro is not on sale yet.</p>
      )}
      {error && (
        <p className="said" data-tone="bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
