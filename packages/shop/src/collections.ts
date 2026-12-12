// The shop's collections: what the front of the shop lists, what each list holds, and where a product's page
// leads back to. One place decides it, for the tiles, the lists, the counts and the breadcrumbs alike, so they
// cannot disagree, and so a new sticker sheet turns up in the right place the day it is synced, with nobody
// editing a page.
//
// It works from the catalog as the storefront shows it (after `foldSizes`), so a thing sold in two sizes is one
// listing here, as it is on the page.

import type { ShopProduct } from './index';

export const COLLECTION_IDS = ['sticker-sheets', 'single-stickers', 'apparel', 'mugs-and-bags'] as const;
export type CollectionId = (typeof COLLECTION_IDS)[number];

/** Everything, grouped as the directory orders it. */
export const ALL = 'all';

export interface Collection {
  id: CollectionId;
  title: string;
  /** The colour of its tile on the front of the shop, by day. */
  tint: string;
  /** Which products the tile shows, most wanted first: a product by its id, and a colour of it if one is meant. The first two that are for sale are used; with none of these, the collection's first products are. */
  featured: { id: string; colour?: string }[];
}

/** The collections, in the order the directory shows them. */
export const COLLECTIONS: readonly Collection[] = [
  { id: 'sticker-sheets', title: 'Sticker sheets', tint: '#ffdfa5', featured: [{ id: '507502964' }, { id: '507502820' }] },
  { id: 'single-stickers', title: 'Single stickers', tint: '#d5eee1', featured: [{ id: '502485675' }, { id: '505551978' }] },
  { id: 'apparel', title: 'Apparel', tint: '#e4def7', featured: [{ id: '505898597', colour: 'Soft Cream' }, { id: '502184986', colour: 'Lavender' }] },
  { id: 'mugs-and-bags', title: 'Mugs & bags', tint: '#ffd7c1', featured: [{ id: '505900018', colour: 'Oyster' }, { id: '505899807' }] },
];

/**
 * A product put in a collection by hand, by its id or its slug, for the one the rules below get wrong. Null keeps
 * it out of every collection: it is then found under "Shop all" only.
 */
export const COLLECTION_OVERRIDES: Readonly<Record<string, CollectionId | null>> = {};

/**
 * How many stickers are on a sheet, by the sheet's id, for the ones that have been counted. The directory says
 * "12 stickers per sheet" only while every sheet for sale is here with the same number; a sheet not here is of
 * unknown size, and the tile then counts designs instead.
 */
export const STICKERS_ON_SHEET: Readonly<Record<string, number>> = { '507502964': 12, '507502820': 12 };

const SHEET = /\bsticker sheets?\b/i;

/** The collection a product is in, or null if it is in none. */
export function collectionOf(product: Pick<ShopProduct, 'id' | 'slug' | 'name' | 'category'>, overrides: Readonly<Record<string, CollectionId | null>> = COLLECTION_OVERRIDES): CollectionId | null {
  for (const key of [product.id, product.slug]) {
    if (key !== undefined && key in overrides) return overrides[key] ?? null;
  }
  // A sheet first, by its name: upstream it is filed with the single stickers.
  if (SHEET.test(product.name)) return 'sticker-sheets';
  switch (product.category) {
    case 'Stickers':
      return 'single-stickers';
    case 'Tees':
    case 'Hoodies':
      return 'apparel';
    case 'Mugs':
    case 'Bags':
      return 'mugs-and-bags';
    default:
      return null;
  }
}

export interface Shelved {
  collection: Collection;
  products: ShopProduct[];
}

/** The collections that have something in them, in directory order, each with its products in the order the catalog lists them. */
export function shelve(products: readonly ShopProduct[], overrides?: Readonly<Record<string, CollectionId | null>>): Shelved[] {
  return COLLECTIONS.map((collection) => ({ collection, products: products.filter((product) => collectionOf(product, overrides) === collection.id) })).filter((entry) => entry.products.length > 0);
}

/** Everything for sale, once each: collection by collection in directory order, then whatever is in none. */
export function shopAll(products: readonly ShopProduct[], overrides?: Readonly<Record<string, CollectionId | null>>): ShopProduct[] {
  const placed = shelve(products, overrides).flatMap((entry) => entry.products);
  return [...placed, ...products.filter((product) => !placed.includes(product))];
}

// ---- What an address asks for -------------------------------------------------

export type ShopView =
  /** The front of the shop: the collections, as tiles. */
  | { kind: 'directory' }
  | { kind: 'collection'; collection: Collection; products: ShopProduct[] }
  /** Everything. `lost` when the address named a collection the shop does not have. */
  | { kind: 'all'; products: ShopProduct[]; lost: boolean }
  /** An address from before there were collections, naming one of the catalog's own shelves: it still shows what it showed. */
  | { kind: 'shelf'; name: string; products: ShopProduct[] };

/**
 * What to show for an address. `?collection=` names a collection, or `all`; one the shop does not have, or has
 * nothing in, shows everything, with a way back. `?shelf=` is the older address, kept working: "Stickers" still
 * means sheets and singles together, as it did when links to it were shared.
 */
export function shopView(products: readonly ShopProduct[], asked: { collection?: string | null; shelf?: string | null }, overrides?: Readonly<Record<string, CollectionId | null>>): ShopView {
  if (asked.collection) {
    if (asked.collection === ALL) return { kind: 'all', products: shopAll(products, overrides), lost: false };
    const found = shelve(products, overrides).find((entry) => entry.collection.id === asked.collection);
    return found ? { kind: 'collection', ...found } : { kind: 'all', products: shopAll(products, overrides), lost: true };
  }
  if (asked.shelf) {
    const on = products.filter((product) => product.category === asked.shelf);
    if (on.length > 0) return { kind: 'shelf', name: asked.shelf, products: on };
    return { kind: 'all', products: shopAll(products, overrides), lost: true };
  }
  return { kind: 'directory' };
}

/** The address of a collection's page, or of everything. */
export function collectionUrl(id: CollectionId | typeof ALL): string {
  return `/shop/?collection=${id}`;
}

/** Where a product's page leads back to: its collection, or null for one that is in none. */
export function crumbOf(product: Pick<ShopProduct, 'id' | 'slug' | 'name' | 'category'>, overrides?: Readonly<Record<string, CollectionId | null>>): { title: string; url: string } | null {
  const id = collectionOf(product, overrides);
  const collection = COLLECTIONS.find((entry) => entry.id === id);
  return collection ? { title: collection.title, url: collectionUrl(collection.id) } : null;
}

// ---- What is said of a collection ---------------------------------------------

const count = (n: number, one: string, many: string) => (n === 1 ? one : many.replace('%', String(n)));

/** How many stickers are on every sheet, if they are all counted and all the same. Null otherwise. */
function everySheetHas(products: readonly ShopProduct[], counted: Readonly<Record<string, number>>): number | null {
  const sizes = new Set(products.map((product) => counted[product.id]));
  const [only] = sizes;
  return sizes.size === 1 && only !== undefined ? only : null;
}

/** A kind of thing, named for how many of it there are: "Mugs", "a tote". */
function kinds(products: readonly ShopProduct[]): string[] {
  const of = (category: string) => products.filter((product) => product.category === category);
  const totes = of('Bags').filter((product) => /\btote\b/i.test(product.name)).length;
  const bags = of('Bags').length;
  return [
    of('Tees').length > 0 ? count(of('Tees').length, 'a tee', 'tees') : '',
    of('Hoodies').length > 0 ? count(of('Hoodies').length, 'a hoodie', 'hoodies') : '',
    of('Mugs').length > 0 ? count(of('Mugs').length, 'a mug', 'mugs') : '',
    bags > 0 ? (totes === bags ? count(bags, 'a tote', 'totes') : count(bags, 'a bag', 'bags')) : '',
  ].filter(Boolean);
}

const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The line under a collection's name on its tile: what is in it, in a few words, from what is really for sale. */
export function tileCaption(entry: Shelved, counted: Readonly<Record<string, number>> = STICKERS_ON_SHEET): string {
  const designs = count(entry.products.length, '1 design', '% designs');
  switch (entry.collection.id) {
    case 'sticker-sheets': {
      const each = everySheetHas(entry.products, counted);
      return each ? `${each} stickers per sheet` : designs;
    }
    case 'single-stickers':
      return designs;
    default: {
      const named = kinds(entry.products);
      return named.length > 0 ? sentence(named.join(' & ')) : designs;
    }
  }
}

/** The line under a collection's heading on its own page. */
export function collectionLine(entry: Shelved, counted: Readonly<Record<string, number>> = STICKERS_ON_SHEET): string {
  switch (entry.collection.id) {
    case 'sticker-sheets':
      // Twelve, and glossy, only while that is true of every sheet.
      return everySheetHas(entry.products, counted) === 12 ? 'Twelve little Professors on each glossy sheet.' : 'Sheets of little Professors, each cut to peel off on its own.';
    case 'single-stickers':
      return 'One Professor at a time. Pick a design, then choose your size.';
    case 'apparel':
      return `Campus ${kinds(entry.products).join(' and ').replace(/\ba /g, '') || 'wear'}.`;
    case 'mugs-and-bags':
      return 'For the coffee run and the book haul.';
  }
}

/** The line under "Shop all". */
export function allLine(products: readonly ShopProduct[]): string {
  return `${count(products.length, 'The 1 design', 'All % designs')}, printed to order.`;
}

/**
 * The two pictures on a collection's tile: its featured products, where they are for sale and have a picture,
 * and otherwise the first of its products that have one. Fewer than two if the collection has fewer.
 */
export function tileArt(entry: Shelved): string[] {
  const pictured = (product: ShopProduct, colour?: string) => product.variants.find((variant) => colour && variant.color === colour && variant.image)?.image ?? product.image;
  const shown = new Set<string>();
  const wanted = entry.collection.featured.flatMap((want) => {
    const product = entry.products.find((candidate) => candidate.id === want.id);
    const picture = product ? pictured(product, want.colour) : null;
    if (!product || !picture) return [];
    shown.add(product.id);
    return [picture];
  });
  // Then others of the collection, never a second picture of a product already shown.
  const rest = entry.products.flatMap((product) => (product.image && !shown.has(product.id) ? [product.image] : []));
  return [...new Set([...wanted, ...rest])].slice(0, 2);
}
