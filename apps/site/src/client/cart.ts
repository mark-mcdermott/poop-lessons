import { CartSchema, MAX_CART_LINES, MAX_LINE_QUANTITY, type Cart } from '@pooplessons/shop';
import { useSyncExternalStore } from 'react';

// The cart, kept in this browser. From boombapbot's `shop/cart.ts`.

const CART_KEY = 'pooplessons.cart.v1';
const EMPTY: Cart = [];
const listeners = new Set<() => void>();
let lines: Cart | null = null;
/** Whether the cart is showing, in its drawer at the side of the page. */
let showing = false;
/** How many pieces have been taken out on this page because they are no longer for sale. */
let gone = 0;

function tell(): void {
  for (const listener of listeners) listener();
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The saved cart, or an empty one if nothing usable was saved. */
function saved(): Cart {
  const text = storage()?.getItem(CART_KEY);
  if (!text) return EMPTY;
  try {
    const parsed = CartSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : EMPTY;
  } catch {
    return EMPTY;
  }
}

function read(): Cart {
  lines ??= saved();
  return lines;
}

function write(next: Cart): void {
  lines = next;
  try {
    storage()?.setItem(CART_KEY, JSON.stringify(next));
  } catch {
    // A browser that will not keep it still has it for this visit.
  }
  tell();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** A line is a variant and how many of it. */
export const cart = {
  add(variantId: string): void {
    const current = read();
    const line = current.find((candidate) => candidate.variantId === variantId);
    if (line) cart.setQuantity(variantId, line.quantity + 1);
    else if (current.length < MAX_CART_LINES) write([...current, { variantId, quantity: 1 }]);
  },
  /** Zero takes the line out. */
  setQuantity(variantId: string, quantity: number): void {
    const wanted = Math.min(quantity, MAX_LINE_QUANTITY);
    write(
      read().flatMap((line) => {
        if (line.variantId !== variantId) return [line];
        return wanted > 0 ? [{ variantId, quantity: wanted }] : [];
      }),
    );
  },
  clear(): void {
    write(EMPTY);
  },
  /**
   * Takes out every line for something that is no longer for sale, and says how many pieces went. Such a line can
   * be neither shown nor bought, so left in it would be counted in the masthead for ever with no way to remove it.
   */
  keepOnly(forSale: ReadonlySet<string>): number {
    const current = read();
    const kept = current.filter((line) => forSale.has(line.variantId));
    if (kept.length === current.length) return 0;
    const went = current.reduce((sum, line) => sum + line.quantity, 0) - kept.reduce((sum, line) => sum + line.quantity, 0);
    gone += went;
    write(kept);
    return went;
  },
  /** Shows the cart in its drawer, from whatever page this is. */
  show(): void {
    if (showing) return;
    showing = true;
    tell();
  },
  hide(): void {
    if (!showing) return;
    showing = false;
    tell();
  },
};

export function useCart(): Cart {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

/** Whether the cart's drawer is open. */
export function useCartShowing(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => showing,
    () => false,
  );
}

/** How many pieces have left the cart on this page because they are no longer for sale. */
export function useCartGone(): number {
  return useSyncExternalStore(
    subscribe,
    () => gone,
    () => 0,
  );
}
