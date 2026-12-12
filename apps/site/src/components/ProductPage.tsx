import { ALL, collectionUrl, crumbOf, formatPrice, noteApplies, pointsOffered, type ShopAnswer, type SizeTable } from '@pooplessons/shop';
import { useRef, useState } from 'react';
import { said } from '../client/api';
import { cart, useCart } from '../client/cart';
import { countInCart, sizeOf, useChoice } from '../client/choice';
import { useKept } from '../client/kept';
import { useQuery } from '../client/useMe';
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

const KIND: Record<SizeTable['kind'], string> = { garment: 'The garment, laid flat', body: 'Your own measurements' };

/**
 * A product's measurements by size, in a box over the page. They are
 * Printful's own for the blank, in inches or centimetres as chosen. The
 * box is the browser's own kind: Escape shuts it, the keyboard stays inside
 * it while it is open, and it gives the keyboard back to the link that opened it.
 */
function SizeGuide({ name, tables }: { name: string; tables: SizeTable[] }) {
  const box = useRef<HTMLDialogElement>(null);
  const units = [...new Set(tables.map((table) => table.unit))];
  const [unit, setUnit] = useState(units[0]);
  // The garment's own measurements first: they are the ones to hold a favourite hoodie up against.
  const shown = tables.filter((table) => table.unit === unit).sort((one, other) => Number(other.kind === 'garment') - Number(one.kind === 'garment'));

  return (
    <>
      <button type="button" className="size-guide-link" onClick={() => box.current?.showModal()}>
        Size guide
      </button>
      <dialog
        className="ask size-guide"
        ref={box}
        aria-label={`Size guide for ${name}`}
        onClick={(event) => {
          // A press on the dimmed page round the box shuts it.
          if (event.target === box.current) box.current?.close();
        }}
      >
        <div className="size-guide-in">
          <button type="button" className="ask-shut" aria-label="Close the size guide" onClick={() => box.current?.close()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
          <h2>Size guide</h2>
          {units.length > 1 && (
            <div className="sizes" role="radiogroup" aria-label="Units">
              {units.map((choice) => (
                <button key={choice} type="button" role="radio" aria-checked={choice === unit} onClick={() => setUnit(choice)}>
                  {choice === 'cm' ? 'Centimeters' : 'Inches'}
                </button>
              ))}
            </div>
          )}
          {shown.map((table) => {
            const sizes = table.rows[0]!.values.map((entry) => entry.size);
            return (
              <div key={table.kind} className="size-table">
                <table>
                  <caption>
                    {KIND[table.kind]}, in {table.unit === 'cm' ? 'centimeters' : 'inches'}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">Size</th>
                      {table.rows.map((row) => (
                        <th key={row.label} scope="col">
                          {row.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {sizes.map((size) => (
                      <tr key={size}>
                        <th scope="row">{size}</th>
                        {table.rows.map((row) => (
                          <td key={row.label}>{row.values.find((entry) => entry.size === size)?.value ?? ''}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
          <p className="note">These are the maker's own measurements for this garment.</p>
        </div>
      </dialog>
    </>
  );
}

/**
 * One product on a page of its own: a big picture, its colours and sizes,
 * and what it is made of. `extras` are more pictures of it, kept with the
 * site, for the row of small ones beside the big one.
 */
export function ProductPage({ extras = [] }: { extras?: string[] }) {
  const { data: shop, error: shut } = useKept<ShopAnswer>('/api/store/catalog');
  // The colour picked on the shop's page comes along in the address.
  const wanted = useQuery('color');
  // The address says which: /shop/<its name>/.
  const named = typeof window === 'undefined' ? '' : (window.location.pathname.split('/').filter(Boolean)[1] ?? '');
  const product = shop?.products.find((candidate) => candidate.slug === named || candidate.id === named || candidate.alsoAt?.includes(named));

  if (shut && !shop) {
    return (
      <main className="wrap">
        <p className="sheet">{said(shut)}</p>
      </main>
    );
  }
  if (!shop || wanted === undefined) return <main className="wrap" aria-busy="true" />;
  if (!product) {
    return (
      <main className="wrap">
        <p className="sheet">
          That is not on the shelves any more. <a href="/shop/">Back to the shop</a>
        </p>
      </main>
    );
  }
  return <Detail key={product.id} product={product} extras={extras} wanted={wanted} />;
}

function Detail({
  product,
  extras,
  wanted,
}: {
  product: ShopAnswer['products'][number];
  extras: string[];
  wanted: string | null;
}) {
  const choice = useChoice(product, wanted);
  // Where this page leads back to: the collection the shop itself files the product under.
  const crumb = crumbOf(product);
  const lines = useCart();
  // A small picture pressed is shown in place of the colour's own. It stays through a change of colour only if it is
  // one of the product's other views, which are the same whatever the colour; a colour's own picture gives way to the new colour's.
  const [shown, setShown] = useState<string | null>(null);
  // Said under the button once it has been pressed with nothing chosen.
  const [asked, setAsked] = useState(false);
  if (!choice) return null;
  const inCart = countInCart(product, lines);
  const about = product.description ? readDescription(product.description) : null;
  // The blank's maker lists every size it cuts. The page lists the ones this product is sold in.
  const sold = [...new Set(product.variants.map((variant) => variant.size).filter((size): size is string => Boolean(size)))];
  // So a mug sold in one size does not list the measurements of the two it is not sold in.
  if (about) about.points = pointsOffered(about.points, sold);
  // The shop's own lines about the thing stand in for the maker's paragraph. The maker's facts stay as they came.
  const lead = product.intro ?? about?.lead ?? [];
  // A warning about light colours is shown with a light colour chosen, and not with a dark one.
  if (about) about.notes = about.notes.filter((note) => noteApplies(note, choice.colour?.code));
  const pictures = [...new Set([choice.image, ...extras].filter((picture): picture is string => Boolean(picture)))];
  const big = shown && extras.includes(shown) ? shown : choice.image;
  const sized = choice.sizes.length > 1;
  const called = choice.colour ? `${product.name} in ${choice.colour.name}` : product.name;

  const firstSize = useRef<HTMLDivElement>(null);
  const zoom = useRef<HTMLDialogElement>(null);

  function add() {
    if (!choice?.variant) {
      setAsked(true);
      // The sizes are where the answer is: the keyboard goes to them, and the page brings them into view.
      const sizes = firstSize.current;
      sizes?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
      sizes?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      return;
    }
    cart.add(choice.variant.id);
    setAsked(false);
    // The cart comes out at the side with the new thing in it, and goes back with "Continue shopping".
    cart.show();
  }

  return (
    <main className="product-page">
      <div className="wrap-wide">
        <nav className="crumbs" aria-label="Where this is">
          <a href="/shop/">Shop</a>
          {crumb ? (
            <>
              <span aria-hidden="true">›</span>
              <a href={crumb.url}>{crumb.title}</a>
            </>
          ) : (
            // A thing in none of the shop's collections is found under everything.
            <>
              <span aria-hidden="true">›</span>
              <a href={collectionUrl(ALL)}>Shop all</a>
            </>
          )}
          <span aria-hidden="true">›</span>
          <span aria-current="page">{product.name}</span>
        </nav>

        <div className="product-top">
          <div className={pictures.length > 1 ? 'gallery with-thumbs' : 'gallery'}>
            {pictures.length > 1 && (
              <div className="thumbs-col" role="group" aria-label="Pictures of this product">
                {pictures.map((picture, index) => (
                  <button key={picture} type="button" aria-pressed={picture === big} aria-label={`Picture ${index + 1} of ${pictures.length}`} onClick={() => setShown(picture)}>
                    <img src={picture} alt="" loading="lazy" />
                  </button>
                ))}
              </div>
            )}
            {big ? (
              // The picture is a button: pressed, it is shown as large as it really is, to read a small crest by.
              <button type="button" className={product.category === 'Stickers' ? 'gallery-big flat' : 'gallery-big'} aria-label={`Look closer at ${called}`} onClick={() => zoom.current?.showModal()}>
                <img src={big} alt={called} width={800} height={800} />
                <span className="gallery-closer" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                    <circle cx="10.5" cy="10.5" r="6.5" />
                    <path d="M15.5 15.5L21 21M10.5 8v5M8 10.5h5" />
                  </svg>
                </span>
              </button>
            ) : (
              <div className="gallery-big">
                <span className="product-blank" />
              </div>
            )}
            {big && (
              // The browser's own kind of box: Escape shuts it, the keyboard stays in it, and it gives the keyboard back to the picture.
              <dialog
                className="ask closer"
                ref={zoom}
                aria-label={called}
                onClick={(event) => {
                  // A press anywhere but the close button shuts it, the picture included: there is nothing else in it to press.
                  if (!(event.target as Element).closest('.ask-shut')) zoom.current?.close();
                }}
              >
                <button type="button" className="ask-shut" aria-label="Close the picture" onClick={() => zoom.current?.close()}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6L6 18" />
                  </svg>
                </button>
                <img src={big} alt={called} width={800} height={800} />
              </dialog>
            )}
          </div>

          <div className="product-buy">
            <h1>{product.name}</h1>
            <p className="price">
              {choice.priceFrom && <span className="price-from">From </span>}
              {formatPrice(choice.priceCents)}
            </p>

            {choice.colours.length > 0 && (
              <div className="pick">
                <p>
                  <strong>Color:</strong> {choice.colour?.name}
                </p>
                <Swatches choice={choice} />
              </div>
            )}

            {sized && (
              <div className="pick">
                <p className="pick-head">
                  <strong>Size</strong>
                  {product.sizeGuide && product.sizeGuide.length > 0 && <SizeGuide name={product.name} tables={product.sizeGuide} />}
                </p>
                <div className="sizes" role="radiogroup" aria-label="Size" aria-required="true" aria-invalid={asked && !choice.variant ? true : undefined} aria-describedby="size-said" ref={firstSize}>
                  {choice.sizes.map((size) => (
                    <button
                      key={size.id}
                      type="button"
                      role="radio"
                      aria-checked={size.id === choice.variant?.id}
                      disabled={size.unavailable}
                      aria-label={size.unavailable ? `${sizeOf(size)}, out of stock` : sizeOf(size)}
                      onClick={() => {
                        choice.setVariant(size.id);
                        setAsked(false);
                      }}
                    >
                      {sizeOf(size)}
                    </button>
                  ))}
                </div>
                {/* What the maker says about the fit belongs where the size is chosen. */}
                {about?.notes.map((note) => (
                  <p key={note} className="fit-note">
                    {note}
                  </p>
                ))}
              </div>
            )}

            <button className="button buy-wide" type="button" onClick={add}>
              <CartIcon /> Add to cart
            </button>
            <p className={asked && !choice.variant ? 'note added wanting' : 'note added'} role="status" id="size-said">
              {asked && !choice.variant ? (
                sized ? (
                  choice.size ? (
                    `Select a size. ${choice.size} is not to be had in this color.`
                  ) : (
                    'Select a size to add this to your cart.'
                  )
                ) : (
                  'That one is out of stock just now.'
                )
              ) : inCart > 0 ? (
                <>
                  Added. {inCart} in your cart.{' '}
                  <button type="button" className="textlink" onClick={() => cart.show()}>
                    See your cart
                  </button>
                </>
              ) : (
                ''
              )}
            </p>

            <Perks />
          </div>
        </div>
      </div>

      {about && (lead.length > 0 || about.points.length > 0 || (!sized && about.notes.length > 0)) && (
        <section className="shop-floor product-details">
          <div className="wrap-wide">
            <h2>Product details</h2>
            <div className="details-cols">
              <div className="stack">
                {lead.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
                {!sized &&
                  about.notes.map((note) => (
                    <p key={note} className="note">
                      {note}
                    </p>
                  ))}
              </div>
              {about.points.length > 0 && (
                <ul className="checks">
                  {about.points.map((point) => (
                    <li key={point}>{point}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      )}
    </main>
  );
}
