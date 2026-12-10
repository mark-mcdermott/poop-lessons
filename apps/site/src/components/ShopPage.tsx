import {
  formatPrice,
  listPrice,
  priceCart,
  subtotalCents,
  type Address,
  type ShippingQuote,
  type ShopAnswer,
  type ShopProduct,
} from '@pooplessons/shop';
import { useEffect, useRef, useState, type SubmitEvent } from 'react';
import { api, said } from '../client/api';
import { cart, useCart, useCartGone } from '../client/cart';
import { productUrl, useChoice, type Choice } from '../client/choice';
import { useKept } from '../client/kept';
import { useQuery } from '../client/useMe';
import { Burst } from './Mascot';

const NO_ADDRESS: Address = { name: '', line1: '', line2: null, city: '', state: null, postalCode: '', country: 'US' };

function days(quote: ShippingQuote): string {
  if (quote.maxDays === 0) return '';
  return quote.minDays === quote.maxDays ? `${quote.maxDays} days` : `${quote.minDays} to ${quote.maxDays} days`;
}

/** The colours a product comes in, as dots to press. */
export function Swatches({ choice }: { choice: Choice }) {
  if (choice.colours.length === 0) return null;
  return (
    <span className="swatches" role="radiogroup" aria-label="Color">
      {choice.colours.map((colour) => (
        <button
          key={colour.name}
          type="button"
          role="radio"
          aria-checked={colour.name === choice.colour?.name}
          aria-label={colour.name}
          title={colour.name}
          style={{ '--dot': colour.code ?? 'var(--color-crease)' } as React.CSSProperties}
          onClick={() => choice.setColour(colour.name)}
        />
      ))}
    </span>
  );
}

export function CartIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 4h2.5l2 11h10l2-8H7" />
      <circle cx="9.5" cy="19" r="1.4" />
      <circle cx="16.5" cy="19" r="1.4" />
    </svg>
  );
}

/** Whether there is a choice of shelf to offer: there is as soon as the shop sells more than one kind of thing. */
export function hasShelves(products: { category?: string | null }[]): boolean {
  return new Set(products.flatMap((product) => (product.category ? [product.category] : []))).size > 1;
}

/**
 * One thing for sale, as a card: one picture, its name, its price, and the
 * colours it comes in. The picture and the name go to its own page, which is
 * where a size is chosen and it is put in the cart; the colours stay here,
 * and change the picture.
 */
function Product({ product }: { product: ShopProduct }) {
  const choice = useChoice(product);
  const warmed = useRef(false);
  if (!choice) return null;
  const url = productUrl(product, choice.colour?.name);
  const listed = listPrice(product);

  // The other colours' pictures are fetched once somebody shows an interest, so a dot pressed changes the picture at once.
  function warm() {
    if (warmed.current) return;
    warmed.current = true;
    for (const colour of choice!.colours) if (colour.image) new Image().src = colour.image;
  }

  return (
    <li className={product.category === 'Stickers' ? 'product flat' : 'product'} onPointerEnter={warm} onFocus={warm}>
      <a className="product-pic" href={url} tabIndex={-1} aria-hidden="true">
        {choice.image ? <img src={choice.image} alt="" width={800} height={800} loading="lazy" /> : <span className="product-blank" />}
      </a>
      <div className="product-words">
        <h3>
          <a href={url}>{product.name}</a>
        </h3>
        {/* The price at one end and the colours at the other, on a row of their own at the foot of the card, so
            the name has the card's whole width and nothing is squeezed beside it. */}
        <div className="product-foot">
          <p className="price">
            {listed.from && <span className="price-from">From </span>}
            {formatPrice(listed.cents)}
          </p>
          {/* Only the dots here: each says its colour's name to a screen reader, and the product's own page spells it out. */}
          {choice.colours.length > 1 && (
            <div className="product-colours">
              <Swatches choice={choice} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}

/** What is true of everything in the shop, said plainly. */
export function Perks() {
  return (
    <ul className="perks-row">
      <li>
        <svg viewBox="0 0 32 32" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 26C5 14 12 6 27 5c0 14-7 21-19 21z" fill="#7fd6a4" />
          <path d="M5 28 19 13" fill="none" />
        </svg>
        Printed to order
      </li>
      <li>
        <svg viewBox="0 0 32 32" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16 4 5 9v14l11 5 11-5V9z" fill="#f6c44f" />
          <path d="M16 14 5 9l11-5 11 5z" fill="#fbdc8e" />
          <path d="M16 14v14M10.5 6.5l11 5v4.5" fill="none" />
        </svg>
        Ships to you
      </li>
      <li>
        <svg viewBox="0 0 32 32" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M16 3.5c1.2 6.8 4.2 10.300 12 12.500-7.800 2.200-10.800 5.700-12 12.500-1.200-6.800-4.200-10.300-12-12.500 7.800-2.200 10.800-5.700 12-12.500z" fill="#f6c44f" />
          <path d="M26 3v5M23.500 5.500h5" fill="none" />
        </svg>
        Impress your friends
      </li>
    </ul>
  );
}

/**
 * The shop: what is for sale, the cart, where it goes and what that costs to
 * send. Paying happens on Stripe's page. Prices come from the server's
 * catalog and shipping from Printful, so what is shown is what is charged.
 */
export function ShopPage() {
  const order = useQuery('order');
  const lines = useCart();
  const { data: shop, error: shut } = useKept<ShopAnswer>('/api/store/catalog');
  const error = shut && !shop ? said(shut) : null;
  /** How many pieces were taken out of the cart on this visit because they are no longer for sale: the cart in the masthead does the taking out. */
  const gone = useCartGone();
  const [address, setAddress] = useState<Address>(NO_ADDRESS);
  const [quotes, setQuotes] = useState<ShippingQuote[] | null>(null);
  const [shippingId, setShippingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What went wrong asking for shipping or starting to pay, said beside the button that was pressed. */
  const [problem, setProblem] = useState<string | null>(null);
  /** The cart only asks where to send things once "Check out" is pressed, so adding something never looks like being hurried to pay. */
  const [checkingOut, setCheckingOut] = useState(false);
  // "Checkout" in the cart's drawer leads here, straight to the address, with the page brought down to it.
  const going = useQuery('checkout');
  const till = useRef<HTMLElement>(null);
  const tillShown = Boolean(shop) && lines.length > 0;
  useEffect(() => {
    if (!going || !tillShown) return;
    setCheckingOut(true);
    till.current?.scrollIntoView({ block: 'start' });
  }, [going, tillShown]);
  /** Which shelf is being looked at, or null for all of them. A product's page links here with one named. */
  const wanted = useQuery('shelf');
  const [shelf, setShelf] = useState<string | null>(null);
  const choosing = hasShelves(shop?.products ?? []);
  useEffect(() => {
    // Only a shelf the shop has: an address naming any other shows everything.
    if (wanted && choosing && shop?.products.some((product) => product.category === wanted)) setShelf(wanted);
  }, [wanted, choosing, shop]);

  /** Shows one shelf, or all of them, and puts that in the address so it can be shared and comes back on a reload. */
  function show(name: string | null) {
    setShelf(name);
    const address = new URL(window.location.href);
    if (name) address.searchParams.set('shelf', name);
    else address.searchParams.delete('shelf');
    window.history.replaceState(null, '', address);
  }

  // The order went through: the cart has done its job.
  useEffect(() => {
    if (order) cart.clear();
  }, [order]);

  // A quote is for one cart and one address. Change either and it is asked for again.
  useEffect(() => {
    setQuotes(null);
    setShippingId(null);
    setProblem(null);
  }, [lines, address]);

  if (order) {
    return (
      <main className="wrap">
        <section className="sheet stack">
          <h1 style={{ fontSize: 'clamp(2rem, 7vw, 3rem)' }}>Thank you. It is on its way to the printer.</h1>
          <p>A confirmation is on its way to your email. Each piece is printed when it is ordered, so allow a few days before it ships.</p>
          <p className="note">Your order is {order}. Keep that if you need to ask about it.</p>
          <div>
            <a className="button" href="/shop/">
              Back to the shop
            </a>
          </div>
        </section>
      </main>
    );
  }
  if (error) {
    return (
      <main className="wrap">
        <p className="sheet">{error}</p>
      </main>
    );
  }
  if (!shop) return <main className="wrap" aria-busy="true" />;

  // Things to wear come before stickers, whatever order Printful lists them in; otherwise shelves keep the order they turn up in.
  const shelves = [...new Set(shop.products.flatMap((product) => (product.category ? [product.category] : [])))].sort(
    (one, other) => Number(one === 'Stickers') - Number(other === 'Stickers'),
  );
  // Shelf by shelf, in the order the shelves first turn up, so a row holds things of a kind and its cards are of a height.
  const shelved = [...shop.products].sort((one, other) => shelves.indexOf(one.category ?? '') - shelves.indexOf(other.category ?? ''));
  const priced = priceCart(shop, lines);
  const subtotal = subtotalCents(priced);
  const pieces = priced.reduce((sum, line) => sum + line.quantity, 0);
  const country = shop.countries.find((candidate) => candidate.code === address.country);
  const shipping = quotes?.find((quote) => quote.id === shippingId) ?? null;
  const set = (field: keyof Address) => (event: { target: { value: string } }) =>
    setAddress((current) => ({ ...current, [field]: event.target.value || (field === 'line2' || field === 'state' ? null : '') }));

  async function quote(event: SubmitEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const answer = await api.post<{ quotes: ShippingQuote[] }>('/api/store/shipping', { items: lines, address });
      setQuotes(answer.quotes);
      setShippingId(answer.quotes[0]?.id ?? null);
    } catch (thrown) {
      setQuotes(null);
      setProblem(said(thrown));
    } finally {
      setBusy(false);
    }
  }

  async function checkOut() {
    setBusy(true);
    setProblem(null);
    try {
      const { url } = await api.post<{ url: string }>('/api/store/checkout', { items: lines, address, shippingId });
      window.location.assign(url);
    } catch (thrown) {
      setProblem(said(thrown));
      setBusy(false);
    }
  }

  return (
    <main className="shop">
      <header className="wrap-wide shop-head">
        <div>
          <h1>
            <Burst />
            The Shop
            <Burst />
          </h1>
          <p>Poop Lessons University gear. Every piece is printed when you order it and sent straight to you.</p>
        </div>
        <img src="/professor-lounging.webp" width={900} height={588} alt="" />
      </header>

      {/* From here down the page is cream, and its top edge is a wave that rises behind the professor. */}
      <div className="shop-floor">
        <svg className="shop-wave" viewBox="0 0 1200 160" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 160V126C12 104 40 90 78 90C112 90 128 104 160 108C196 112 214 96 252 96C292 96 308 116 346 118C392 120 410 100 452 96C500 92 520 108 562 100C604 92 618 62 660 44C700 26 730 30 770 20C830 4 900 2 950 22C984 36 992 58 1030 62C1064 66 1080 56 1110 66C1150 80 1168 108 1200 112V160Z" />
        </svg>
        <div className="wrap-wide shop-in">
          <Perks />

      {gone > 0 && (
        <p className="slip" role="status">
          {gone === 1 ? 'One thing in your cart is' : `${gone} things in your cart are`} no longer for sale, so {gone === 1 ? 'it was' : 'they were'} taken out.
        </p>
      )}

      {priced.length > 0 && (
        <p className="slip">
          {pieces} in your cart, {formatPrice(subtotal)}. <a href="#cart">Check out</a>
        </p>
      )}

      {shop.products.length === 0 ? (
        <section className="sheet stack" style={{ maxWidth: '44rem' }}>
          <h2>The shelves are empty for now</h2>
          <p>Hoodies, stickers and mugs are on the way. Come back soon.</p>
        </section>
      ) : (
        <>
          {/* A way to see one shelf at a time, as soon as there is more than one kind of thing. */}
          {shelves.length > 1 && choosing && (
            <div className="shelves" role="group" aria-label="Show">
              {['All', ...shelves].map((name) => (
                <button key={name} type="button" aria-pressed={(shelf ?? 'All') === name} onClick={() => show(name === 'All' ? null : name)}>
                  {name}
                </button>
              ))}
            </div>
          )}
          <ul className="products">
            {shelved
              .filter((product) => !shelf || product.category === shelf)
              .map((product) => (
                <Product key={product.id} product={product} />
              ))}
          </ul>
        </>
      )}

      {priced.length > 0 && (
        <section className="sheet stack till" style={{ maxWidth: '44rem', '--gap': '1.4rem' } as React.CSSProperties} id="cart" ref={till}>
          <h2>Checkout</h2>
          <ul className="cart-lines">
            {priced.map(({ product, variant, quantity }) => (
              <li key={variant.id}>
                <span>
                  <strong>{product.name}</strong>
                  {product.variants.length > 1 && <span className="note"> {variant.label}</span>}
                </span>
                <span className="stepper">
                  <button type="button" aria-label={`One fewer ${product.name}`} onClick={() => cart.setQuantity(variant.id, quantity - 1)}>
                    −
                  </button>
                  <span aria-label="Quantity">{quantity}</span>
                  <button type="button" aria-label={`One more ${product.name}`} onClick={() => cart.setQuantity(variant.id, quantity + 1)}>
                    +
                  </button>
                </span>
                <span className="cart-price">{formatPrice(variant.priceCents * quantity)}</span>
                <button type="button" className="cart-bin" aria-label={`Remove ${product.name} from your cart`} onClick={() => cart.setQuantity(variant.id, 0)}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M4 7h16M10 4h4M6.5 7l.8 12a1.5 1.5 0 0 0 1.5 1.4h6.4a1.5 1.5 0 0 0 1.5-1.4l.8-12M10 11v5.5M14 11v5.5" />
                  </svg>
                </button>
              </li>
            ))}
            {/* The last line of the list, so its amount stands in the same column as the prices. */}
            <li className="cart-total">
              <strong>Subtotal</strong>
              <span />
              <strong className="cart-price">{formatPrice(subtotal)}</strong>
              <span />
            </li>
          </ul>

          {!shop.payments ? (
            <p className="said">The shop is not taking orders yet. Your cart will keep.</p>
          ) : !checkingOut ? (
            // Set well apart from the list above it: the list is for checking, this is for going.
            <div className="stack" style={{ '--gap': '1.3rem', marginTop: '2.6rem' } as React.CSSProperties}>
              <div>
                <button className="button go" type="button" onClick={() => setCheckingOut(true)}>
                  Check out &rarr;
                </button>
              </div>
              <p className="note">Or keep looking. Your cart will keep. Shipping is worked out at the next step.</p>
            </div>
          ) : (
            <>
              <form className="stack" onSubmit={quote}>
                <h3>Where is it going?</h3>
                <label className="field">
                  <span>Name</span>
                  <input required maxLength={100} value={address.name} onChange={set('name')} autoComplete="name" />
                </label>
                <label className="field">
                  <span>Address</span>
                  <input required maxLength={200} value={address.line1} onChange={set('line1')} autoComplete="address-line1" />
                </label>
                <label className="field">
                  <span>Apartment or suite, if any</span>
                  <input maxLength={200} value={address.line2 ?? ''} onChange={set('line2')} autoComplete="address-line2" />
                </label>
                <label className="field">
                  <span>Country</span>
                  <select
                    value={address.country}
                    onChange={(event) => setAddress((current) => ({ ...current, country: event.target.value, state: null }))}
                    autoComplete="country"
                  >
                    {shop.countries.map((choice) => (
                      <option key={choice.code} value={choice.code}>
                        {choice.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>City</span>
                  <input required maxLength={100} value={address.city} onChange={set('city')} autoComplete="address-level2" />
                </label>
                {country && country.states.length > 0 && (
                  <label className="field">
                    <span>State or province</span>
                    <select required value={address.state ?? ''} onChange={set('state')} autoComplete="address-level1">
                      <option value="">Choose one</option>
                      {country.states.map((choice) => (
                        <option key={choice.code} value={choice.code}>
                          {choice.name}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="field">
                  <span>Postal code</span>
                  <input required maxLength={20} value={address.postalCode} onChange={set('postalCode')} autoComplete="postal-code" />
                </label>
                {!quotes && (
                  <div>
                    <button className="button" type="submit" disabled={busy}>
                      {busy ? <i className="waiting" /> : null}
                      See shipping prices
                    </button>
                  </div>
                )}
              </form>

              {problem && (
                <p className="said" data-tone="bad" role="alert">
                  {problem}
                </p>
              )}

              {quotes && (
                <div className="stack unroll">
                  <fieldset className="question">
                    <legend>How should it be sent?</legend>
                    <div className="options">
                      {quotes.map((choice) => (
                        <label key={choice.id} className="option" data-state={choice.id === shippingId ? 'right' : undefined}>
                          <input type="radio" name="shipping" checked={choice.id === shippingId} onChange={() => setShippingId(choice.id)} />
                          <span>
                            {choice.label} <span className="note">{days(choice)}</span>
                          </span>
                          <span className="mark">{formatPrice(choice.cents)}</span>
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  {shipping && (
                    <p>
                      <strong>Total {formatPrice(subtotal + shipping.cents)}</strong>
                    </p>
                  )}
                  <button className="button big" type="button" disabled={busy || !shipping} onClick={checkOut}>
                    {busy ? <i className="waiting" /> : null}
                    Pay with Stripe
                  </button>
                  <p className="note">You pay on Stripe's page. Poop Lessons never sees your card.</p>
                </div>
              )}
            </>
          )}
        </section>
      )}
        </div>
      </div>
    </main>
  );
}
