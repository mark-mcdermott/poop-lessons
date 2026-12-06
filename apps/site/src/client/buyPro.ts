import { useState } from 'react';
import type { Me } from '@pooplessons/lessons';
import { api, said } from './api';
import { beginAsGuest } from './guest';

/**
 * Going to Stripe's page to buy Pro, from wherever the button is. Somebody
 * with no account begins as a guest first, where that is allowed, and need
 * make no account. Where it is not, `needsAccount` is set, and the page
 * offers the way to one.
 */
export function useBuyPro(me: Me | null | undefined) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsAccount, setNeedsAccount] = useState(false);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      if (!me && (await beginAsGuest('buy')) !== 'begun') {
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

  return { buy, busy, error, needsAccount };
}
