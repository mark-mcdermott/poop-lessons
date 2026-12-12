import { describe, expect, it } from 'vitest';
import shopData from '../data/shop.json';
import { ALL, COLLECTIONS, ShopCatalogSchema, allLine, collectionLine, collectionOf, collectionUrl, crumbOf, foldSizes, shelve, shopAll, shopView, tileArt, tileCaption, type ShopProduct } from '../src/index';

let next = 900;
const product = (name: string, category: string | undefined, more: Partial<ShopProduct> = {}): ShopProduct => {
  next += 1;
  const id = more.id ?? String(next);
  return {
    id,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name,
    image: `/shop/${id}.webp`,
    ...(category ? { category } : {}),
    variants: [{ id: `v${id}`, catalogVariantId: 1, label: 'One size', priceCents: 800 }],
    ...more,
  } as ShopProduct;
};

const SHOP = [
  product('Professor Poo Learning Sticker Sheet', 'Stickers', { id: '507502964' }),
  product('Reading Professor Eco Tote Bag', 'Bags'),
  product('Academic Crest Mug', 'Mugs'),
  product('Academic Crest Unisex T-Shirt', 'Tees'),
  product('Professor Poo Reading Sticker', 'Stickers'),
  product('Academic Crest Unisex Hoodie', 'Hoodies'),
  product('Professor Poo Hobbies Sticker Sheet', 'Stickers', { id: '507502820' }),
];
const names = (products: ShopProduct[]) => products.map((entry) => entry.name);
const shelf = (id: string, products = SHOP) => shelve(products).find((entry) => entry.collection.id === id)!;

describe('which collection a product is in', () => {
  it('puts a sheet with the sheets by its name, though it is filed with the stickers', () => {
    expect(collectionOf(SHOP[0]!)).toBe('sticker-sheets');
    expect(collectionOf(product('Space STICKER SHEETS, set of two', 'Stickers'))).toBe('sticker-sheets');
    expect(collectionOf(SHOP[4]!)).toBe('single-stickers');
    // The whole phrase, not a word that happens to hold it.
    expect(collectionOf(product('Sticker Sheetmetal Sign', 'Stickers'))).toBe('single-stickers');
  });

  it('puts tees and hoodies together, and mugs and bags', () => {
    expect([SHOP[3]!, SHOP[5]!].map((entry) => collectionOf(entry))).toEqual(['apparel', 'apparel']);
    expect([SHOP[1]!, SHOP[2]!].map((entry) => collectionOf(entry))).toEqual(['mugs-and-bags', 'mugs-and-bags']);
  });

  it('has no collection for a kind of thing it does not know', () => {
    expect(collectionOf(product('Enamel Pin', 'Pins'))).toBeNull();
    expect(collectionOf(product('A thing with no shelf', undefined))).toBeNull();
  });

  it('lets one be placed by hand, by id or by slug, or kept out', () => {
    const pin = product('Enamel Pin', 'Pins');
    expect(collectionOf(pin, { [pin.id]: 'mugs-and-bags' })).toBe('mugs-and-bags');
    expect(collectionOf(pin, { 'enamel-pin': 'apparel' })).toBe('apparel');
    expect(collectionOf(SHOP[0]!, { '507502964': null })).toBeNull();
  });
});

describe('the directory', () => {
  it('lists the collections in its own order, each with its products, whatever order the catalog is in', () => {
    expect(shelve(SHOP).map((entry) => [entry.collection.id, entry.products.length])).toEqual([
      ['sticker-sheets', 2],
      ['single-stickers', 1],
      ['apparel', 2],
      ['mugs-and-bags', 2],
    ]);
  });

  it('shows a new sheet with the sheets the day it is synced', () => {
    const more = [...SHOP, product('Professor Poo Music Sticker Sheet', 'Stickers')];
    expect(names(shelf('sticker-sheets', more).products)).toContain('Professor Poo Music Sticker Sheet');
    expect(shelf('single-stickers', more).products).toHaveLength(1);
  });

  it('has no tile for a collection with nothing in it', () => {
    const noWear = SHOP.filter((entry) => entry.category !== 'Tees' && entry.category !== 'Hoodies');
    expect(shelve(noWear).map((entry) => entry.collection.id)).toEqual(['sticker-sheets', 'single-stickers', 'mugs-and-bags']);
    expect(shelve([])).toEqual([]);
  });

  it('keeps everything reachable: Shop all has each product once, the uncategorized last', () => {
    const more = [product('Enamel Pin', 'Pins'), ...SHOP];
    const all = shopAll(more);
    expect(all).toHaveLength(more.length);
    expect(new Set(all).size).toBe(more.length);
    expect(names(all).slice(0, 2)).toEqual(['Professor Poo Learning Sticker Sheet', 'Professor Poo Hobbies Sticker Sheet']);
    expect(names(all).at(-1)).toBe('Enamel Pin');
  });
});

describe('what a tile says and shows', () => {
  it('says how many stickers are on a sheet only while every sheet is counted and the same', () => {
    expect(tileCaption(shelf('sticker-sheets'))).toBe('12 stickers per sheet');
    const mixed = [...SHOP, product('Professor Poo Mini Sticker Sheet', 'Stickers', { id: '777' })];
    // One of unknown size: designs are counted instead.
    expect(tileCaption(shelf('sticker-sheets', mixed))).toBe('3 designs');
    // And one counted, but of another size.
    expect(tileCaption(shelf('sticker-sheets', mixed), { '507502964': 12, '507502820': 12, '777': 6 })).toBe('3 designs');
    expect(tileCaption(shelf('sticker-sheets', mixed), { '507502964': 12, '507502820': 12, '777': 12 })).toBe('12 stickers per sheet');
  });

  it('counts designs for single stickers, and names the kinds for the rest', () => {
    expect(tileCaption(shelf('single-stickers'))).toBe('1 design');
    expect(tileCaption(shelf('apparel'))).toBe('A tee & a hoodie');
    expect(tileCaption(shelf('apparel', [...SHOP, product('Crest Tee', 'Tees'), product('Crest Hoodie', 'Hoodies')]))).toBe('Tees & hoodies');
    expect(tileCaption(shelf('mugs-and-bags', [...SHOP, product('Throne Mug', 'Mugs')]))).toBe('Mugs & a tote');
    expect(tileCaption(shelf('mugs-and-bags', SHOP.filter((entry) => entry.category !== 'Bags')))).toBe('A mug');
    expect(tileCaption(shelf('mugs-and-bags', [...SHOP, product('Backpack', 'Bags')]))).toBe('A mug & bags');
  });

  it('describes the sheets as twelve to a glossy sheet only while they all are', () => {
    expect(collectionLine(shelf('sticker-sheets'))).toBe('Twelve little Professors on each glossy sheet.');
    const mixed = [...SHOP, product('Professor Poo Mini Sticker Sheet', 'Stickers')];
    expect(collectionLine(shelf('sticker-sheets', mixed))).not.toMatch(/twelve|12/i);
    expect(collectionLine(shelf('apparel'))).toBe('Campus tee and hoodie.');
    expect(allLine(SHOP)).toBe('All 7 designs, printed to order.');
  });

  it('shows the featured products, and others in their place when one is not for sale', () => {
    expect(tileArt(shelf('sticker-sheets'))).toEqual(['/shop/507502964.webp', '/shop/507502820.webp']);
    // The second featured sheet is gone: the first stays, and another sheet stands in.
    const swapped = [...SHOP.filter((entry) => entry.id !== '507502820'), product('Professor Poo Music Sticker Sheet', 'Stickers', { id: '555' })];
    expect(tileArt(shelf('sticker-sheets', swapped))).toEqual(['/shop/507502964.webp', '/shop/555.webp']);
    // Neither featured product is here at all: the collection's own first two are shown.
    expect(tileArt(shelf('apparel'))).toHaveLength(2);
    // One product, one picture; and one with no picture is passed over.
    expect(tileArt(shelf('single-stickers'))).toHaveLength(1);
    expect(tileArt(shelf('single-stickers', [product('Blank Sticker', 'Stickers', { image: null })]))).toEqual([]);
  });

  it('shows a featured colour where the product comes in it', () => {
    const tee = product('Know Your Stuff Tee', 'Tees', {
      id: '505898597',
      variants: [
        { id: 'a', catalogVariantId: 1, label: 'Black / M', priceCents: 2000, color: 'Black', image: '/shop/tee-black.webp' },
        { id: 'b', catalogVariantId: 2, label: 'Soft Cream / M', priceCents: 2000, color: 'Soft Cream', image: '/shop/tee-cream.webp' },
      ],
    });
    expect(tileArt(shelf('apparel', [tee]))).toEqual(['/shop/tee-cream.webp']);
  });
});

describe('what an address shows', () => {
  it('shows the directory with nothing asked for', () => {
    expect(shopView(SHOP, {})).toEqual({ kind: 'directory' });
    expect(shopView(SHOP, { collection: null, shelf: null })).toEqual({ kind: 'directory' });
  });

  it('shows a collection, or everything', () => {
    const sheets = shopView(SHOP, { collection: 'sticker-sheets' });
    expect(sheets.kind === 'collection' && names(sheets.products)).toEqual(['Professor Poo Learning Sticker Sheet', 'Professor Poo Hobbies Sticker Sheet']);
    const all = shopView(SHOP, { collection: ALL });
    expect(all.kind === 'all' && [all.products.length, all.lost]).toEqual([7, false]);
  });

  it('shows everything, and says it is lost, for a collection the shop does not have or has nothing in', () => {
    expect(shopView(SHOP, { collection: 'socks' })).toMatchObject({ kind: 'all', lost: true });
    const noWear = SHOP.filter((entry) => collectionOf(entry) !== 'apparel');
    expect(shopView(noWear, { collection: 'apparel' })).toMatchObject({ kind: 'all', lost: true });
  });

  it('keeps old shelf addresses showing what they showed', () => {
    const stickers = shopView(SHOP, { shelf: 'Stickers' });
    // Sheets and singles together, as that address always meant.
    expect(stickers.kind === 'shelf' && stickers.products).toHaveLength(3);
    const tees = shopView(SHOP, { shelf: 'Tees' });
    expect(tees.kind === 'shelf' && names(tees.products)).toEqual(['Academic Crest Unisex T-Shirt']);
    expect(shopView(SHOP, { shelf: 'Socks' })).toMatchObject({ kind: 'all', lost: true });
  });

  it('leads a product back to its collection', () => {
    expect(crumbOf(SHOP[0]!)).toEqual({ title: 'Sticker sheets', url: '/shop/?collection=sticker-sheets' });
    expect(crumbOf(SHOP[5]!)).toEqual({ title: 'Apparel', url: collectionUrl('apparel') });
    expect(crumbOf(product('Enamel Pin', 'Pins'))).toBeNull();
  });
});

describe("today's shop", () => {
  const today = foldSizes(ShopCatalogSchema.parse(shopData)).products;

  it('has four collections and fourteen listings, each in exactly one collection', () => {
    const shelves = shelve(today);
    expect(shelves.map((entry) => [entry.collection.title, entry.products.length])).toEqual([
      ['Sticker sheets', 2],
      ['Single stickers', 5],
      ['Apparel', 4],
      ['Mugs & bags', 3],
    ]);
    expect(today).toHaveLength(14);
    expect(shopAll(today)).toHaveLength(14);
    expect(shelves.flatMap((entry) => entry.products)).toHaveLength(14);
  });

  it('has the two sheets at $8, and the two sizes of one sticker as one listing', () => {
    const sheets = shelf('sticker-sheets', today).products;
    expect(names(sheets).sort()).toEqual(['Professor Poo Hobbies Sticker Sheet', 'Professor Poo Learning Sticker Sheet']);
    expect(sheets.flatMap((entry) => entry.variants.map((variant) => variant.priceCents))).toEqual([800, 800]);
    const singles = names(shelf('single-stickers', today).products);
    expect(singles.filter((name) => /know your/i.test(name))).toHaveLength(1);
  });

  it('says what the tiles in the design say, and shows two pictures on each', () => {
    const shelves = shelve(today);
    expect(shelves.map((entry) => tileCaption(entry))).toEqual(['12 stickers per sheet', '5 designs', 'Tees & hoodies', 'Mugs & a tote']);
    for (const entry of shelves) expect(tileArt(entry)).toHaveLength(2);
    expect(tileArt(shelves[2]!)).toEqual(['/shop/505898597-soft-cream.webp', '/shop/502184986-lavender.webp']);
    expect(COLLECTIONS).toHaveLength(4);
  });
});
