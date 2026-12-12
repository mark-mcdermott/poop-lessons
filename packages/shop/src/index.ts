import { z } from 'zod';

// The shop's catalog: what is for sale, in which sizes, for how much, and
// where it can be sent. `data/shop.json` is written by `pnpm shop:sync` from
// the Printful store. The page shows prices from it and the server charges
// from it, so the two cannot disagree. Shipping is not in it: Printful
// quotes that for each address.
//
// The catalog itself is in `./catalog`, apart from this, and only the server
// reads it: a page that imported it would carry every product's name in its
// script, into editions of the site that do not show the shop at all.

const Cents = z.number().int().positive();

export const ShopVariantSchema = z.object({
  /** Printful's sync variant id. It is also what a cart line refers to. */
  id: z.string().regex(/^\d+$/),
  /** Printful's id for the blank garment in this size, which its shipping quotes are asked by. */
  catalogVariantId: z.number().int().positive(),
  /** What the buyer picks: a size, or a size and colour. */
  label: z.string().min(1),
  priceCents: Cents,
  /** The colour's name, when the product comes in colours. */
  color: z.string().min(1).optional(),
  /** And how to paint a dot of it: "#rrggbb". */
  colorCode: z.string().regex(/^#[0-9a-f]{6}$/).optional(),
  size: z.string().min(1).optional(),
  /** A picture of the product in this colour, as a path on this site. */
  image: z.string().startsWith('/').optional(),
  /** True when Printful says it cannot be had just now. Left out when it can. */
  unavailable: z.literal(true).optional(),
});

/** One table of a size guide: a measurement to a row, a size to a column. */
export const SizeTableSchema = z.object({
  /** What was measured: the garment laid flat, or the person who will wear it. */
  kind: z.enum(['garment', 'body']),
  unit: z.enum(['inches', 'cm']),
  rows: z.array(z.object({ label: z.string().min(1), values: z.array(z.object({ size: z.string().min(1), value: z.string().min(1) })).min(1) })).min(1),
});
export type SizeTable = z.infer<typeof SizeTableSchema>;
export type ShopVariant = z.infer<typeof ShopVariantSchema>;

export const ShopProductSchema = z.object({
  /** Printful's sync product id. */
  id: z.string().regex(/^\d+$/),
  /** What its own page is called in an address. Left out of a catalog written before products had pages. */
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).optional(),
  name: z.string().min(1),
  /** A path on this site, or null when there is no picture yet. */
  image: z.string().startsWith('/').nullable(),
  /** The shelf it goes on: "Hoodies", "Stickers" and so on. */
  category: z.string().min(1).optional(),
  /** What Printful says about the thing it is printed on: the cloth, the cut, the weight. */
  description: z.string().min(1).optional(),
  /** Its measurements by size, as Printful gives them for the blank. Left out when Printful has none. */
  sizeGuide: z.array(SizeTableSchema).optional(),
  /** The shop's own opening lines about it, in place of the maker's paragraph. Put on by the site as it answers, and not kept in the catalog. */
  intro: z.array(z.string().min(1)).optional(),
  /** Other names its page answers to: those of products that were folded into it, so an old link still arrives. */
  alsoAt: z.array(z.string()).optional(),
  variants: z.array(ShopVariantSchema).min(1),
});
export type ShopProduct = z.infer<typeof ShopProductSchema>;

export const CountrySchema = z.object({
  /** Two letters, as Printful and the post office know it. */
  code: z.string().regex(/^[A-Z]{2}$/),
  name: z.string().min(1),
  /** States or provinces, where an address there needs one. */
  states: z.array(z.object({ code: z.string().min(1), name: z.string().min(1) })),
});
export type Country = z.infer<typeof CountrySchema>;

export const ShopCatalogSchema = z.object({
  /** When the products were last read from Printful. */
  syncedAt: z.string().nullable(),
  /** Where Printful delivers. */
  countries: z.array(CountrySchema),
  products: z.array(ShopProductSchema),
});
export type ShopCatalog = z.infer<typeof ShopCatalogSchema>;

/** A product named as another is, with a size in brackets after it: "… Stickers (Small)". */
const SIZE_IN_BRACKETS = / \((?:mini|small|medium|large|big|extra large|xl)\)$/i;

/** The number a size starts with, for putting sizes in order: 2 for 2″×2″. Null for a size that is a word. */
const measure = (size: string | undefined): number | null => {
  const found = /^\d+(?:\.\d+)?/.exec(size ?? '');
  return found ? Number(found[0]) : null;
};

/**
 * Puts on one card what is one thing in more than one size. Printful has some
 * products twice, because a design in other sizes is another product there:
 * "Stickers" and "Stickers (Small)". On the shelf those read as two things
 * that look the same. Where the second differs from the first in size and in
 * nothing else, its sizes are added to the first's and it is not shown apart.
 *
 * Nothing about a size changes: each keeps its own id, its own price and the
 * item Printful makes for it, so the cart, the charge and the order are what
 * they were. Two products that differ in what they are made of or how they
 * are described are left as two.
 */
export function foldSizes(catalog: ShopCatalog): ShopCatalog {
  const folded = new Map<string, ShopProduct>();
  const gone = new Set<string>();
  for (const small of catalog.products) {
    const bracket = SIZE_IN_BRACKETS.exec(small.name);
    if (!bracket) continue;
    const base = catalog.products.find((other) => other.id !== small.id && other.name === small.name.slice(0, bracket.index));
    if (!base || gone.has(base.id)) continue;
    const into = folded.get(base.id) ?? base;
    const sizes = (product: ShopProduct) => product.variants.map((variant) => variant.size);
    const colours = (product: ShopProduct) => [...new Set(product.variants.map((variant) => variant.color ?? ''))].sort().join('|');
    const sameThing = base.category === small.category && base.description === small.description && colours(base) === colours(small);
    const sizesApart = sizes(small).every((size) => size !== undefined && !sizes(into).includes(size)) && sizes(into).every((size) => size !== undefined);
    if (!sameThing || !sizesApart) continue;
    const variants = [...into.variants, ...small.variants];
    // Smallest first, when every size starts with a number. Otherwise in the order they came.
    if (variants.every((variant) => measure(variant.size) !== null)) variants.sort((one, other) => measure(one.size)! - measure(other.size)!);
    folded.set(base.id, { ...into, variants, alsoAt: [...(into.alsoAt ?? []), small.slug ?? small.id] });
    gone.add(small.id);
  }
  if (gone.size === 0) return catalog;
  return { ...catalog, products: catalog.products.filter((product) => !gone.has(product.id)).map((product) => folded.get(product.id) ?? product) };
}

/** What the site answers when the page asks what is for sale. */
export const ShopAnswerSchema = ShopCatalogSchema.extend({
  /** Whether an order can be paid for right now. */
  payments: z.boolean(),
});
export type ShopAnswer = z.infer<typeof ShopAnswerSchema>;

export const SHOP_CURRENCY = 'usd';

/** The shop is open once there is something to sell and somewhere to send it. */
export function shopIsOpen(catalog: ShopCatalog): boolean {
  return catalog.products.length > 0 && catalog.countries.length > 0;
}

const line = (max: number) => z.string().trim().min(1).max(max);

/** Where an order goes. `state` is required only where the country has states. */
export const AddressSchema = z.object({
  name: line(100),
  line1: line(200),
  line2: z.string().trim().max(200).nullable(),
  city: line(100),
  state: z.string().trim().max(10).nullable(),
  postalCode: line(20),
  country: z.string().regex(/^[A-Z]{2}$/),
});
export type Address = z.infer<typeof AddressSchema>;

/** What is wrong with an address for this catalog, or null. */
export function addressProblem(catalog: ShopCatalog, address: Address): string | null {
  const country = catalog.countries.find((candidate) => candidate.code === address.country);
  if (!country) return 'I cannot ship to that country.';
  if (country.states.length > 0 && !country.states.some((state) => state.code === address.state)) {
    return 'Choose a state or province.';
  }
  return null;
}

/** One way Printful can send an order to an address, and what it costs. */
export const ShippingQuoteSchema = z.object({
  /** Printful's name for the method, which the order is placed with. */
  id: z.string().min(1),
  label: z.string().min(1),
  cents: z.number().int().nonnegative(),
  minDays: z.number().int().nonnegative(),
  maxDays: z.number().int().nonnegative(),
});
export type ShippingQuote = z.infer<typeof ShippingQuoteSchema>;

export const QuoteAnswerSchema = z.object({ quotes: z.array(ShippingQuoteSchema).min(1) });
export const CheckoutAnswerSchema = z.object({ url: z.string().url() });

/** A cart and where it is going: what the page sends to ask for quotes. */
export const QuoteRequestSchema = z.object({ items: z.lazy(() => CartSchema), address: AddressSchema });
/** The same, with the method chosen: what the page sends to check out. */
export const CheckoutRequestSchema = QuoteRequestSchema.extend({ shippingId: z.string().min(1).max(60) });

export const MAX_CART_LINES = 20;
export const MAX_LINE_QUANTITY = 10;

export const CartLineSchema = z.object({
  variantId: z.string().regex(/^\d+$/),
  quantity: z.number().int().min(1).max(MAX_LINE_QUANTITY),
});
export type CartLine = z.infer<typeof CartLineSchema>;

export const CartSchema = z.array(CartLineSchema).max(MAX_CART_LINES);
export type Cart = z.infer<typeof CartSchema>;

/** A cart line with what the catalog says about it. */
export interface PricedLine {
  product: ShopProduct;
  variant: ShopVariant;
  quantity: number;
}

export function findVariant(
  catalog: ShopCatalog,
  variantId: string,
): { product: ShopProduct; variant: ShopVariant } | null {
  for (const product of catalog.products) {
    const variant = product.variants.find((candidate) => candidate.id === variantId);
    if (variant) return { product, variant };
  }
  return null;
}

/**
 * The cart as the catalog prices it. A line whose variant is no longer for
 * sale is left out, and lines for the same variant are added together.
 */
export function priceCart(catalog: ShopCatalog, cart: Cart): PricedLine[] {
  const quantities = new Map<string, number>();
  for (const line of cart) {
    quantities.set(line.variantId, (quantities.get(line.variantId) ?? 0) + line.quantity);
  }
  const lines: PricedLine[] = [];
  for (const [variantId, quantity] of quantities) {
    const found = findVariant(catalog, variantId);
    if (found) lines.push({ ...found, quantity: Math.min(quantity, MAX_LINE_QUANTITY) });
  }
  return lines;
}

export function subtotalCents(lines: PricedLine[]): number {
  return lines.reduce((sum, line) => sum + line.variant.priceCents * line.quantity, 0);
}

export function formatPrice(cents: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: SHOP_CURRENCY.toUpperCase() }).format(
    cents / 100,
  );
}

/** A size as it is compared: "2″ × 2″" and "2″×2″" are one. */
const plainSize = (size: string) => size.replace(/\s+/g, '').toLowerCase();

/**
 * One of the points Printful makes about a blank, with any list of sizes in it
 * cut down to the sizes this product is sold in. The blank comes in every size
 * its maker cuts; a product is offered in the ones its owner chose, and a page
 * that lists a size nobody can pick is promising what the shop will not send.
 *
 * Only a point that begins "Sizes:" is touched, and only if something of the
 * list is left: one whose sizes are written some other way is shown as it came.
 */
export function sizesOffered(point: string, sizes: string[]): string {
  const listed = /^(Sizes?:\s*)(.+)$/i.exec(point);
  if (!listed) return point;
  const sold = new Set(sizes.map(plainSize));
  const kept = listed[2]!.split(/,\s*/).filter((entry) => {
    // "2″ × 2″ (5.1 × 5.1 cm)": the size is what comes before the bracket.
    const size = plainSize(entry.split('(')[0]!);
    return sold.has(size);
  });
  return kept.length > 0 ? `${listed[1]}${kept.join(', ')}` : point;
}

/** Whether a colour, as its hex code, is a light one: nearer white than black to the eye. One with no code is not counted as light. */
export function isLightColour(code: string | null | undefined): boolean {
  const hex = /^#?([0-9a-f]{6})$/i.exec(code?.trim() ?? '')?.[1];
  if (!hex) return false;
  const [red, green, blue] = [0, 2, 4].map((at) => {
    const part = parseInt(hex.slice(at, at + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue > 0.4;
}

/**
 * Whether a maker's note belongs on the page for the colour chosen. The maker writes one note for a blank in all
 * its colours, and a warning that a thin fabric is see-through "in lighter colors" is true of the white shirt and
 * only puzzling on the black one. So a note that is about light colours is shown for a light colour and left out
 * for a dark one. Any other note is about every colour, and so is every note on a thing of one colour.
 */
export function noteApplies(note: string, colourCode: string | null | undefined): boolean {
  if (!/\b(lighter|light|pale)[- ](colou?rs?|shades?)\b/i.test(note)) return true;
  return colourCode ? isLightColour(colourCode) : true;
}

/**
 * What a product costs, for where it is shown without a size or colour chosen. If everything of it that can be
 * bought costs the same, that is its price. If not, it is the least of them, and `from` says so, so the card can
 * read "From $5.50" and not promise the cheapest price for all of it.
 */
export function listPrice(product: ShopProduct): { cents: number; from: boolean } {
  const forSale = product.variants.filter((variant) => !variant.unavailable);
  const prices = (forSale.length > 0 ? forSale : product.variants).map((variant) => variant.priceCents);
  const least = Math.min(...prices);
  return { cents: least, from: prices.some((price) => price !== least) };
}

/**
 * The points about a blank that are true of what this shop sells of it. A maker's list covers every size it makes:
 * a mug's reads "11 oz mug dimensions…", "15 oz mug dimensions…", "20 oz mug dimensions…", and a shop that sells
 * the 11 oz alone should not look as if the others were to be had. So a point that opens with a size is kept only
 * if that size is sold, and a list of sizes is cut to the ones sold. Everything else is shown as it came.
 */
export function pointsOffered(points: string[], sizes: string[]): string[] {
  const sold = new Set(sizes.map(plainSize));
  // Only where the product is sold by such a size at all: a tote's "1″ wide straps" is not a size of tote.
  const measured = [...sold].some((size) => /\d/.test(size));
  return points
    .filter((point) => {
      const opens = /^(\d+(?:[.,]\d+)?\s*(?:oz|ml|cm|in|″))(?=\s|$)/i.exec(point);
      return !opens || !measured || sold.has(plainSize(opens[1]!));
    })
    .map((point) => sizesOffered(point, sizes));
}

/** The shelves whose things are worn, and so fit one body and not another. */
const WORN = new Set(['Tees', 'Hoodies', 'Sweatshirts', 'Hats']);

/**
 * Whether a shopper has to say which size before this can go in a cart. Clothes do: the first size on the list is
 * nobody's size in particular, and one sent in it by default comes back. A sticker or a mug that comes in sizes
 * starts on one, since any of them is the thing asked for.
 */
export function asksForSize(product: ShopProduct): boolean {
  const sizes = new Set(product.variants.map((variant) => variant.size).filter(Boolean));
  return sizes.size > 1 && WORN.has(product.category ?? '');
}

/**
 * The size a product's page opens on, of the ones in the colour showing: none where the shopper has to say, and
 * elsewhere the least dear that can be had, so the page opens on the price its card showed.
 */
export function openingSize(product: ShopProduct, inColour: ShopVariant[]): ShopVariant | null {
  if (asksForSize(product)) return null;
  const open = inColour.filter((variant) => !variant.unavailable);
  return open.reduce<ShopVariant | null>((least, variant) => (least === null || variant.priceCents < least.priceCents ? variant : least), null);
}


export * from './collections';
