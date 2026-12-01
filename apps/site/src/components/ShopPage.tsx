import {
  formatPrice,
  priceCart,
  subtotalCents,
  type Address,
  type ShippingQuote,
  type ShopAnswer,
  type ShopProduct,
} from '@pooplessons/shop';
import { useEffect, useState, type SubmitEvent } from 'react';
import { api, said } from '../client/api';
import { cart, useCart } from '../client/cart';
import { useKept } from '../client/kept';
import { useQuery } from '../client/useMe';

const NO_ADDRESS: Address = { name: '', line1: '', line2: null, city: '', state: null, postalCode: '', country: 'US' };

function days(quote: ShippingQuote): string {
  if (quote.maxDays === 0) return '';
  return quote.minDays === quote.maxDays ? `${quote.maxDays} days` : `${quote.minDays} to ${quote.maxDays} days`;
}

/** One thing for sale: its picture, its sizes, and the button that puts one in the cart. */
function Product({ product }: { product: ShopProduct }) {
  const [variantId, setVariantId] = useState(product.variants[0]?.id ?? '');
  const lines = useCart();
  const variant = product.variants.find((candidate) => candidate.id === variantId) ?? product.variants[0];
  if (!variant) return null;
  // How many of this thing, in any size, the cart holds.
  const inCart = lines.reduce((sum, line) => (product.variants.some((choice) => choice.id === line.variantId) ? sum + line.quantity : sum), 0);
  return (
    <li className="product stack">
      {product.image ? <img src={product.image} alt="" loading="lazy" /> : <div className="product-blank" aria-hidden="true" />}
      <h3>{product.name}</h3>
      <p className="price">{formatPrice(variant.priceCents)}</p>
      <div className="buy-row">
        {product.variants.length > 1 && (
          <label className="field">
            <span>Size</span>
            <select value={variant.id} onChange={(event) => setVariantId(event.target.value)}>
              {product.variants.map((choice) => (
                <option key={choice.id} value={choice.id}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="button" type="button" onClick={() => cart.add(variant.id)}>
          Add to cart
        </button>
      </div>
      <p className="note added" role="status">
        {inCart > 0 ? `Added. ${inCart} in your cart.` : ''}
      </p>
    </li>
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
  const [address, setAddress] = useState<Address>(NO_ADDRESS);
  const [quotes, setQuotes] = useState<ShippingQuote[] | null>(null);
  const [shippingId, setShippingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** What went wrong asking for shipping or starting to pay, said beside the button that was pressed. */
  const [problem, setProblem] = useState<string | null>(null);
  /** The cart only asks where to send things once "Check out" is pressed, so adding something never looks like being hurried to pay. */
  const [checkingOut, setCheckingOut] = useState(false);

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
    <main className="wrap-wide stack" style={{ '--gap': '2rem' } as React.CSSProperties}>
      <header className="page-head">
        <h1>The shop</h1>
        <p>Poop Lessons University gear. Every piece is printed when you order it and sent straight to you.</p>
      </header>

      {priced.length > 0 && (
        <p className="slip">
          {pieces} in your cart, {formatPrice(subtotal)}. <a href="#cart">See your cart</a>
        </p>
      )}

      {shop.products.length === 0 ? (
        <section className="sheet stack" style={{ maxWidth: '44rem' }}>
          <h2>The shelves are empty for now</h2>
          <p>Hoodies, stickers and mugs are on the way. Come back soon.</p>
        </section>
      ) : (
        <ul className="products">
          {shop.products.map((product) => (
            <Product key={product.id} product={product} />
          ))}
        </ul>
      )}

      {priced.length > 0 && (
        <section className="sheet stack" style={{ maxWidth: '44rem', '--gap': '1.4rem' } as React.CSSProperties} id="cart">
          <h2>Your cart</h2>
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
    </main>
  );
}
