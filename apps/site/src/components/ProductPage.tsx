import { formatPrice, type ShopAnswer } from '@pooplessons/shop';
import { useState } from 'react';
import { said } from '../client/api';
import { cart, useCart } from '../client/cart';
import { countInCart, sizeOf, useChoice } from '../client/choice';
import { useKept } from '../client/kept';
import { CartIcon, Perks, Swatches } from './ShopPage';

/** What Printful says about a blank: a paragraph or two, then its points, then now and then a warning about the fit. */
function readDescription(text: string): { lead: string[]; points: string[]; notes: string[] } {
  const lines = text
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
  const isPoint = (line: string) => /^[•\-*]\s*/.test(line);
  const firstPoint = lines.findIndex(isPoint);
  return {
    lead: lines.filter((line, index) => !isPoint(line) && (firstPoint === -1 || index < firstPoint)),
    points: lines.filter(isPoint).map((line) => line.replace(/^[•\-*]\s*/, '')),
    notes: lines.filter((line, index) => !isPoint(line) && firstPoint !== -1 && index > firstPoint).map((line) => line.replace(/^Disclaimer:\s*/i, '')),
  };
}

/**
 * One product on a page of its own: a big picture, its colours and sizes,
 * and what it is made of. `extras` are more pictures of it, kept with the
 * site, for the row of small ones beside the big one.
 */
export function ProductPage({ extras = [] }: { extras?: string[] }) {
  const { data: shop, error: shut } = useKept<ShopAnswer>('/api/store/catalog');
  // The address says which: /shop/<its name>/.
  const named = typeof window === 'undefined' ? '' : (window.location.pathname.split('/').filter(Boolean)[1] ?? '');
  const product = shop?.products.find((candidate) => candidate.slug === named || candidate.id === named);

  if (shut && !shop) {
    return (
      <main className="wrap">
        <p className="sheet">{said(shut)}</p>
      </main>
    );
  }
  if (!shop) return <main className="wrap" aria-busy="true" />;
  if (!product) {
    return (
      <main className="wrap">
        <p className="sheet">
          That is not on the shelves any more. <a href="/shop/">Back to the shop</a>
        </p>
      </main>
    );
  }
  return <Detail key={product.id} product={product} extras={extras} />;
}

function Detail({ product, extras }: { product: ShopAnswer['products'][number]; extras: string[] }) {
  const choice = useChoice(product);
  const lines = useCart();
  // A small picture pressed is shown in place of the colour's own, until another colour is chosen.
  const [shown, setShown] = useState<string | null>(null);
  if (!choice) return null;
  const inCart = countInCart(product, lines);
  const about = product.description ? readDescription(product.description) : null;
  const pictures = [...new Set([choice.image, ...extras].filter((picture): picture is string => Boolean(picture)))];
  const big = shown && pictures.includes(shown) ? shown : choice.image;

  return (
    <main className="wrap-wide product-page">
      <nav className="crumbs" aria-label="Where this is">
        <a href="/shop/">Shop</a>
        {product.category && (
          <>
            <span aria-hidden="true">›</span>
            <a href={`/shop/?shelf=${encodeURIComponent(product.category)}`}>{product.category}</a>
          </>
        )}
        <span aria-hidden="true">›</span>
        <span>{product.name}</span>
      </nav>

      <div className="product-top">
        <div className={pictures.length > 1 ? 'gallery with-thumbs' : 'gallery'}>
          {pictures.length > 1 && (
            <div className="thumbs-col">
              {pictures.map((picture) => (
                <button key={picture} type="button" aria-pressed={picture === big} aria-label="Show this picture" onClick={() => setShown(picture)}>
                  <img src={picture} alt="" loading="lazy" />
                </button>
              ))}
            </div>
          )}
          <div className="gallery-big">{big ? <img src={big} alt={choice.colour ? `${product.name} in ${choice.colour.name}` : product.name} /> : <span className="product-blank" />}</div>
        </div>

        <div className="product-buy">
          <h1>{product.name}</h1>
          <p className="price">{formatPrice(choice.variant.priceCents)}</p>
          {about?.lead[0] && <p>{about.lead[0]}</p>}

          {choice.colours.length > 0 && (
            <div className="pick">
              <p>
                <strong>Color:</strong> {choice.colour?.name}
              </p>
              <span
                onClick={() => setShown(null)}
                // Choosing a colour goes back to that colour's own picture.
              >
                <Swatches choice={choice} />
              </span>
            </div>
          )}

          {choice.sizes.length > 1 && (
            <div className="pick">
              <p>
                <strong>Size</strong>
              </p>
              <div className="sizes" role="radiogroup" aria-label="Size">
                {choice.sizes.map((size) => (
                  <button key={size.id} type="button" role="radio" aria-checked={size.id === choice.variant.id} onClick={() => choice.setVariant(size.id)}>
                    {sizeOf(size)}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button className="button go buy-wide" type="button" onClick={() => cart.add(choice.variant.id)}>
            <CartIcon /> Add to cart
          </button>
          <p className="note added" role="status">
            {inCart > 0 && (
              <>
                Added. {inCart} in your cart. <a href="/shop/#cart">See your cart</a>
              </>
            )}
          </p>

          <Perks />
        </div>
      </div>

      {about && (about.lead.length > 1 || about.points.length > 0 || about.notes.length > 0) && (
        <section className="sheet stack product-details">
          <h2>Details</h2>
          {about.lead.slice(1).map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
          {about.points.length > 0 && (
            <ul className="checks">
              {about.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          )}
          {about.notes.map((note) => (
            <p key={note} className="note">
              {note}
            </p>
          ))}
        </section>
      )}
    </main>
  );
}
