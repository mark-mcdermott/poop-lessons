import { formatPrice, priceCart, subtotalCents, type ShopAnswer } from '@pooplessons/shop';
import { useEffect, useRef } from 'react';
import { cart, useCart, useCartGone, useCartShowing } from '../client/cart';
import { productUrl, sizeOf } from '../client/choice';
import { useKept } from '../client/kept';

/** How many pieces are in the cart, whatever they are. */
function usePieces(): number {
  return useCart().reduce((sum, line) => sum + line.quantity, 0);
}

/** The bag in the masthead: how many things are in the cart, and the way to see them from any page. */
export function CartButton() {
  const pieces = usePieces();
  return (
    <button type="button" className="bag" aria-haspopup="dialog" aria-label={pieces > 0 ? `Your cart: ${pieces} in it` : 'Your cart'} onClick={() => cart.show()}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M5.5 8h13l1 11.2a1.6 1.6 0 0 1-1.6 1.8H6.1a1.6 1.6 0 0 1-1.6-1.8z" fill="var(--color-paper)" />
        <path d="M8.8 10.5V7a3.2 3.2 0 0 1 6.4 0v3.5" />
      </svg>
      {pieces > 0 && <span className="count">{pieces}</span>}
    </button>
  );
}

/** Which one of a product a line is: its colour and its size for a thing that comes in colours, and otherwise what the shop calls it. */
function which(variant: ShopAnswer['products'][number]['variants'][number]): string {
  return variant.colorCode && variant.color ? `${variant.color} · ${sizeOf(variant)}` : variant.label;
}

/**
 * The cart, in a drawer at the side of whatever page this is: what is in it,
 * more or fewer of each, a way to take each out, what it comes to, and the
 * way to pay. On a phone it fills the screen.
 */
export function CartDrawer() {
  const lines = useCart();
  const showing = useCartShowing();
  const gone = useCartGone();
  const box = useRef<HTMLDialogElement>(null);
  const pressedOutside = useRef(false);
  // The shelves are only asked for when there is something in the cart to look up, or the drawer is open.
  const { data: shop, fresh } = useKept<ShopAnswer>(lines.length > 0 || showing ? '/api/store/catalog' : null);

  // Once today's shelves are known, anything in the cart that is no longer on them is taken out, so the number on
  // the bag is never of things that cannot be seen or bought. Only today's answer may do this: shelves kept from
  // an earlier visit might be missing something added since.
  useEffect(() => {
    if (!shop || !fresh) return;
    cart.keepOnly(new Set(shop.products.flatMap((product) => product.variants.map((variant) => variant.id))));
  }, [shop, fresh]);

  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    if (showing && !dialog.open) dialog.showModal();
    if (!showing && dialog.open) dialog.close();
  }, [showing]);

  /** Whether a press landed on the dimmed page beside the drawer and not on the drawer. */
  function outside(event: React.MouseEvent): boolean {
    const edges = box.current?.getBoundingClientRect();
    if (!edges || event.target !== box.current) return false;
    return event.clientX < edges.left || event.clientX > edges.right || event.clientY < edges.top || event.clientY > edges.bottom;
  }

  const priced = shop ? priceCart(shop, lines) : [];
  const pieces = priced.reduce((sum, line) => sum + line.quantity, 0);

  return (
    <dialog
      className="cart-drawer"
      ref={box}
      aria-label="Your cart"
      onClose={() => cart.hide()}
      // A press that starts and ends on the page beside the drawer shuts it.
      onMouseDown={(event) => (pressedOutside.current = outside(event))}
      onClick={(event) => {
        if (pressedOutside.current && outside(event)) cart.hide();
        pressedOutside.current = false;
      }}
    >
      <header>
        <h2>Your cart{pieces > 0 ? ` (${pieces})` : ''}</h2>
        <button type="button" className="drawer-shut" aria-label="Close your cart" onClick={() => cart.hide()}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" aria-hidden="true">
            <path d="M6 6l12 12M18 6L6 18" />
          </svg>
        </button>
      </header>

      {gone > 0 && (
        <p className="note" role="status">
          {gone === 1 ? 'One thing in your cart is' : `${gone} things in your cart are`} no longer for sale, so {gone === 1 ? 'it was' : 'they were'} taken out.
        </p>
      )}

      {lines.length > 0 && !shop ? (
        <p className="note" aria-busy="true">
          <i className="waiting" /> Getting your cart
        </p>
      ) : priced.length === 0 ? (
        <div className="drawer-empty">
          {/* The Professor, looking for it. */}
          <img src="/professor/moment/hook-b.webp" alt="" width={440} height={440} loading="lazy" />
          <h3>Nothing in here yet.</h3>
          <p className="note">Even professors need a little retail therapy.</p>
          <a className="button sunny drawer-pay" href="/shop/">
            Explore the shop &rarr;
          </a>
        </div>
      ) : (
        <>
          <ul className="drawer-lines">
            {priced.map(({ product, variant, quantity }) => (
              <li key={variant.id}>
                <a className="drawer-picture" href={productUrl(product, variant.color)} tabIndex={-1} aria-hidden="true">
                  {(variant.image ?? product.image) && <img src={variant.image ?? product.image ?? undefined} alt="" loading="lazy" />}
                </a>
                <div>
                  <a className="drawer-name" href={productUrl(product, variant.color)}>
                    {product.name}
                  </a>
                  {product.variants.length > 1 && <span className="note">{which(variant)}</span>}
                  <span className="drawer-price">{formatPrice(variant.priceCents)}</span>
                  <span className="drawer-row">
                    <span className="stepper">
                      <button type="button" aria-label={`One fewer ${product.name}`} onClick={() => cart.setQuantity(variant.id, quantity - 1)}>
                        −
                      </button>
                      <span aria-label="Quantity">{quantity}</span>
                      <button type="button" aria-label={`One more ${product.name}`} onClick={() => cart.setQuantity(variant.id, quantity + 1)}>
                        +
                      </button>
                    </span>
                    <button type="button" className="cart-bin" aria-label={`Remove ${product.name} from your cart`} onClick={() => cart.setQuantity(variant.id, 0)}>
                      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M4 7h16M10 4h4M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 11v5.5M14 11v5.5" />
                      </svg>
                    </button>
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <footer>
            <p className="drawer-total">
              <strong>Subtotal</strong>
              <strong>{formatPrice(subtotalCents(priced))}</strong>
            </p>
            <p className="note">Shipping is worked out at checkout.</p>
            {/* Paying is done on the shop's own page, where the address and the shipping are asked for. */}
            <a className="button sunny drawer-pay" href="/shop/?checkout=1#cart" onClick={() => cart.hide()}>
              Checkout &rarr;
            </a>
            <button type="button" className="textlink" onClick={() => cart.hide()}>
              Continue shopping
            </button>
          </footer>
        </>
      )}
    </dialog>
  );
}
