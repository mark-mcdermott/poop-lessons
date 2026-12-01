import type { Me } from '@pooplessons/lessons';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api';
import { forgetKept, preloadNext } from './kept';
import { IN_APP } from './server';
import { remembered } from './remembered';

export interface Account {
  /** `undefined` while it is being asked for the first time, `null` when nobody is logged in. */
  me: Me | null | undefined;
  /** Asks again, after something that changes the numbers in the masthead. */
  refresh: () => Promise<void>;
}

export function useMe(): Account {
  const [me, setMe] = useState<Me | null | undefined>(() => remembered.get());
  const refresh = useCallback(async () => {
    try {
      const me = await api.get<Me>('/api/me');
      remembered.set(me);
      setMe(me);
      // With this page drawn, get the others ready while it is being read.
      const ahead = () => void preloadNext(me.reviewsDue, !IN_APP);
      if ('requestIdleCallback' in window) window.requestIdleCallback(ahead, { timeout: 2000 });
      else setTimeout(ahead, 400);
    } catch (error) {
      // Only "nobody is logged in" empties it. A hiccup leaves what was there.
      if (error instanceof ApiError && error.status === 401) {
        forgetKept();
        remembered.set(null);
        setMe(null);
      } else setMe((current) => current ?? null);
    }
  }, []);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { me, refresh };
}

/** A value from the page's address, read once the page is in a browser. */
export function useQuery(name: string): string | null | undefined {
  const [value, setValue] = useState<string | null | undefined>(undefined);
  useEffect(() => setValue(new URLSearchParams(window.location.search).get(name)), [name]);
  return value;
}
