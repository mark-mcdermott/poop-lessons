import { describe, expect, it } from 'vitest';
import { designOf, mockupOf, pictureOf, shelfOf, slugOf, toCatalogCountries, toCatalogProduct, toCents, toSizeGuide } from '../../../scripts/sync-shop.mjs';
import {
  AddressSchema,
  ShopCatalogSchema,
  ShopProductSchema,
  addressProblem,
  findVariant,
  foldSizes,
  formatPrice,
  asksForSize,
  isLightColour,
  openingSize,
  pointsOffered,
  listPrice,
  noteApplies,
  priceCart,
  shopIsOpen,
  sizesOffered,
  subtotalCents,
  type ShopCatalog,
} from '../src';
import { SHOP } from '../src/catalog';

const catalog: ShopCatalog = {
  syncedAt: null,
  countries: [
    { code: 'DE', name: 'Germany', states: [] },
    { code: 'US', name: 'United States', states: [{ code: 'TX', name: 'Texas' }] },
  ],
  products: [
    {
      id: '100',
      name: 'Hoodie',
      image: null,
      variants: [
        { id: '1001', catalogVariantId: 501, label: 'M', priceCents: 4000 },
        { id: '1002', catalogVariantId: 502, label: 'XL', priceCents: 4200 },
      ],
    },
  ],
};

const address = { name: 'Pat', line1: '1 Snare St', line2: null, city: 'Austin', state: 'TX', postalCode: '78701', country: 'US' };

describe('the shop catalog', () => {
  it('the committed catalog is valid', () => {
    expect(ShopCatalogSchema.safeParse(SHOP).success).toBe(true);
  });

  it('is open only with something to sell and somewhere to send it', () => {
    expect(shopIsOpen(catalog)).toBe(true);
    expect(shopIsOpen({ ...catalog, countries: [] })).toBe(false);
    expect(shopIsOpen({ ...catalog, products: [] })).toBe(false);
  });

  it('wants a country it ships to, and a state where the country has them', () => {
    expect(addressProblem(catalog, address)).toBeNull();
    expect(addressProblem(catalog, { ...address, country: 'DE', state: null })).toBeNull();
    expect(addressProblem(catalog, { ...address, state: null })).toMatch(/state/);
    expect(addressProblem(catalog, { ...address, state: 'ZZ' })).toMatch(/state/);
    expect(addressProblem(catalog, { ...address, country: 'FR' })).toMatch(/country/);
    expect(AddressSchema.safeParse({ ...address, line1: '   ' }).success).toBe(false);
  });

  it('prices a cart from the catalog, adds repeated lines together and drops what is not for sale', () => {
    const lines = priceCart(catalog, [
      { variantId: '1001', quantity: 1 },
      { variantId: '9999', quantity: 3 },
      { variantId: '1002', quantity: 2 },
      { variantId: '1001', quantity: 1 },
    ]);
    expect(lines.map((line) => [line.variant.label, line.quantity])).toEqual([
      ['M', 2],
      ['XL', 2],
    ]);
    expect(subtotalCents(lines)).toBe(16400);
    expect(formatPrice(16400)).toBe('$164.00');
  });
});

describe('reading a product from Printful', () => {
  // The shape of Printful's answer to GET /store/products/{id}, cut down to what is read.
  const detail = {
    sync_product: { id: 494200338, name: 'Unisex Hoodie', thumbnail_url: 'https://example.com/hoodie.png' },
    sync_variants: [
      { id: 1, variant_id: 24975, name: 'Unisex Hoodie / S', size: 'S', color: 'Bone', retail_price: '36.50', currency: 'USD' },
      { id: 2, variant_id: 24976, name: 'Unisex Hoodie / M', size: 'M', color: 'Bone', retail_price: '38.00', currency: 'USD' },
      { id: 3, variant_id: 24977, name: 'Unisex Hoodie / L', size: 'L', color: 'Bone', retail_price: '38.00', currency: 'USD', is_ignored: true },
    ],
  };

  it('keeps the variants for sale, labelled by size and priced in cents', () => {
    const product = toCatalogProduct(detail, '/shop/494200338.png');
    expect(ShopProductSchema.safeParse(product).success).toBe(true);
    expect(product.variants).toEqual([
      { id: '1', catalogVariantId: 24975, label: 'S', priceCents: 3650, color: 'Bone', size: 'S' },
      { id: '2', catalogVariantId: 24976, label: 'M', priceCents: 3800, color: 'Bone', size: 'M' },
    ]);
    expect(product).toMatchObject({ slug: 'unisex-hoodie', category: 'Hoodies' });
  });

  it('adds what Printful says about the blank, and a picture for each colour', () => {
    const blank = {
      product: { type_name: 'Hoodie', description: '  Soft fleece.\n• Kangaroo pocket  ' },
      variants: [
        { id: 24975, color_code: '#E5DCC8' },
        { id: 24976, color_code: 'not a colour' },
      ],
    };
    const product = toCatalogProduct(detail, null, { blank, pictures: new Map([['Bone', '/shop/494200338-bone.png']]) });
    expect(ShopProductSchema.safeParse(product).success).toBe(true);
    expect(product.description).toBe('Soft fleece.\n• Kangaroo pocket');
    expect(product.variants[0]).toMatchObject({ colorCode: '#e5dcc8', image: '/shop/494200338-bone.png' });
    expect(product.variants[1]).not.toHaveProperty('colorCode');
  });

  it('gives a variant its own picture where it has one, over the picture of its colour', () => {
    const pictures = new Map([
      ['Bone', '/shop/494200338-bone.png'],
      ['2', '/shop/494200338-bone-m.png'],
    ]);
    const product = toCatalogProduct(detail, null, { pictures });
    expect(product.variants.map((variant) => variant.image)).toEqual(['/shop/494200338-bone.png', '/shop/494200338-bone-m.png']);
  });

  it('reads a size guide as Printful measured it, for the sizes on sale only', () => {
    const answer = {
      size_tables: [
        {
          type: 'product_measure',
          unit: 'inches',
          measurements: [
            { type_label: 'Length', values: [{ size: 'S', value: '27' }, { size: 'M', value: '28' }, { size: '5XL', value: '34' }] },
            { type_label: 'Chest', values: [{ size: 'S', min_value: '38', max_value: '41' }] },
          ],
        },
        { type: 'international', unit: 'none', measurements: [{ type_label: 'US size', values: [{ size: 'S', value: '36' }] }] },
      ],
    };
    expect(toSizeGuide(answer, ['S', 'M'])).toEqual([
      {
        kind: 'garment',
        unit: 'inches',
        rows: [
          { label: 'Length', values: [{ size: 'S', value: '27' }, { size: 'M', value: '28' }] },
          { label: 'Chest', values: [{ size: 'S', value: '38–41' }] },
        ],
      },
    ]);
    expect(toSizeGuide(null, ['S'])).toEqual([]);
  });

  it('marks what cannot be had just now', () => {
    const out = { ...detail, sync_variants: detail.sync_variants.map((variant, index) => ({ ...variant, availability_status: index === 0 ? 'out_of_stock' : 'active' })) };
    const product = toCatalogProduct(out, null);
    expect(ShopProductSchema.safeParse(product).success).toBe(true);
    expect(product.variants.map((variant) => variant.unavailable)).toEqual([true, undefined]);
  });

  it('names a product for its address, puts it on a shelf, and finds its mock-up', () => {
    expect(slugOf('Know Your Shit Unisex Hoodie')).toBe('know-your-shit-unisex-hoodie');
    expect(slugOf('  Café  “Crest” Tee! ')).toBe('cafe-crest-tee');
    expect(shelfOf('Academic Crest Sticker')).toBe('Stickers');
    expect(shelfOf('P Hat')).toBe('Hats');
    expect(shelfOf('Poop Lessons University Tee')).toBe('Tees');
    expect(shelfOf('Thing', 'Kiss-Cut Stickers')).toBe('Stickers');
    expect(shelfOf('Lamp')).toBe('Other');
    expect(mockupOf({ files: [{ type: 'default', preview_url: 'a' }, { type: 'preview', preview_url: 'b' }] })).toBe('b');
    expect(mockupOf({})).toBeNull();
    const sticker = { files: [{ type: 'default', preview_url: 'design' }, { type: 'preview', preview_url: 'mockup' }] };
    expect(designOf(sticker)).toBe('design');
    expect(pictureOf('Academic Crest Sticker', sticker)).toBe('design');
    expect(pictureOf('Academic Crest Unisex Hoodie', sticker)).toBe('mockup');
    expect(pictureOf('A Sticker', { files: [{ type: 'preview', preview_url: 'mockup' }] })).toBe('mockup');
  });

  it('names the colour too when there is more than one', () => {
    const twoColours = {
      ...detail,
      sync_variants: [detail.sync_variants[0], { ...detail.sync_variants[1], color: 'Black' }],
    };
    expect(toCatalogProduct(twoColours, null).variants.map((variant) => variant.label)).toEqual([
      'Bone / S',
      'Black / M',
    ]);
  });

  it('lists countries by name, with their states where they have them', () => {
    const countries = toCatalogCountries([
      { code: 'US', name: 'United States', states: [{ code: 'TX', name: 'Texas' }], region: 'americas' },
      { code: 'DE', name: 'Germany', states: null, region: 'europe' },
    ]);
    expect(countries).toEqual([
      { code: 'DE', name: 'Germany', states: [] },
      { code: 'US', name: 'United States', states: [{ code: 'TX', name: 'Texas' }] },
    ]);
  });

  it('refuses a price it cannot read or a currency the shop does not charge in', () => {
    expect(toCents('36.50')).toBe(3650);
    expect(() => toCents('free')).toThrow();
    const euros = { ...detail, sync_variants: [{ ...detail.sync_variants[0], currency: 'EUR' }] };
    expect(() => toCatalogProduct(euros, null)).toThrow(/EUR/);
  });
});

describe('one card for one thing in several sizes', () => {
  const sticker = (id: string, name: string, sizes: [string, string, number][], more: object = {}) => ({
    id,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    name,
    image: null,
    category: 'Stickers',
    description: 'Vinyl, matte.',
    variants: sizes.map(([variant, size, priceCents], at) => ({ id: variant, catalogVariantId: 900 + Number(variant) + at, label: size, size, color: 'Satin', priceCents })),
    ...more,
  });
  const shelves = (products: ShopCatalog['products']): ShopCatalog => ({ syncedAt: null, countries: catalog.countries, products });
  const big = sticker('1', 'Poo Stickers', [['11', '4″×4″', 600], ['12', '5″×5″', 650]]);
  const small = sticker('2', 'Poo Stickers (Small)', [['21', '2″×2″', 550], ['22', '3″×3″', 600]]);

  it('folds the smaller sizes into the first, smallest first, each with its own id, price and item', () => {
    const folded = foldSizes(shelves([big, small]));
    expect(folded.products).toHaveLength(1);
    const [one] = folded.products;
    expect(one!.name).toBe('Poo Stickers');
    expect(one!.alsoAt).toEqual(['poo-stickers-small']);
    expect(one!.variants.map((variant) => [variant.id, variant.size, variant.priceCents])).toEqual([
      ['21', '2″×2″', 550],
      ['22', '3″×3″', 600],
      ['11', '4″×4″', 600],
      ['12', '5″×5″', 650],
    ]);
    for (const variant of [...big.variants, ...small.variants]) expect(findVariant(folded, variant.id)?.variant).toEqual(variant);
    expect(subtotalCents(priceCart(folded, [{ variantId: '21', quantity: 2 }, { variantId: '12', quantity: 1 }]))).toBe(1750);
  });

  it('leaves two products that differ in more than size as two', () => {
    expect(foldSizes(shelves([big, { ...small, description: 'Clear vinyl, gloss.' }])).products).toHaveLength(2);
    expect(foldSizes(shelves([big, { ...small, category: 'Magnets' }])).products).toHaveLength(2);
    expect(foldSizes(shelves([big, sticker('2', 'Poo Stickers (Small)', [['21', '4″×4″', 550]])])).products).toHaveLength(2);
    expect(foldSizes(shelves([big, sticker('3', 'Other Stickers (Small)', [['31', '2″×2″', 550]])])).products).toHaveLength(2);
  });

  it('shows the committed catalog with the "Know your shit" stickers once, in four sizes', () => {
    const stickers = SHOP.products.filter((product) => product.name.includes('Know your shit') && product.category === 'Stickers');
    expect(stickers).toHaveLength(1);
    expect(stickers[0]!.variants.map((variant) => [variant.size, variant.priceCents])).toEqual([
      ['2″×2″', 550],
      ['3″×3″', 600],
      ['4″×4″', 600],
      ['5″×5″', 650],
    ]);
  });
});

describe('the sizes a page lists', () => {
  const point = 'Sizes: 2″ × 2″ (5.1 × 5.1 cm), 3″ × 3″ (7.6 × 7.6 cm), 4″ × 4″ (10.2 × 10.2 cm), 5″ × 5″ (12.7 × 12.7 cm), 6″ × 6″ (15.2 × 15.2 cm)';

  it('are the ones the product is sold in, and no others', () => {
    expect(sizesOffered(point, ['2″×2″', '3″×3″', '4″×4″', '5″×5″'])).toBe('Sizes: 2″ × 2″ (5.1 × 5.1 cm), 3″ × 3″ (7.6 × 7.6 cm), 4″ × 4″ (10.2 × 10.2 cm), 5″ × 5″ (12.7 × 12.7 cm)');
    expect(sizesOffered(point, ['4″×4″'])).toBe('Sizes: 4″ × 4″ (10.2 × 10.2 cm)');
  });

  it('leaves alone what is not a list of sizes, or one it cannot match', () => {
    expect(sizesOffered('Vinyl with matte finish', ['2″×2″'])).toBe('Vinyl with matte finish');
    expect(sizesOffered(point, ['S', 'M'])).toBe(point);
  });

  it('lists no size of any sticker in the shop that cannot be bought', () => {
    for (const product of SHOP.products.filter((each) => each.category === 'Stickers')) {
      const sold = product.variants.map((variant) => variant.size ?? '');
      const points = (product.description ?? '').split('\n').map((line) => sizesOffered(line.replace(/^[•\-*]\s*/, ''), sold));
      expect(points.join(' ')).not.toContain('6″');
    }
  });
});

describe("a maker's note about light colours", () => {
  const sheer = 'The fabric is slightly sheer and may appear see-through, especially in lighter colors or under certain lighting conditions.';

  it('knows a light colour from a dark one', () => {
    expect(isLightColour('#ffffff')).toBe(true);
    expect(isLightColour('#e7d4c0')).toBe(true);
    expect(isLightColour('#cececc')).toBe(true);
    expect(isLightColour('#0c0c0c')).toBe(false);
    expect(isLightColour('#212642')).toBe(false);
    expect(isLightColour(null)).toBe(false);
    expect(isLightColour('cream')).toBe(false);
  });

  it('is shown for a light colour and left out for a dark one', () => {
    expect(noteApplies(sheer, '#ffffff')).toBe(true);
    expect(noteApplies(sheer, '#e7d4c0')).toBe(true);
    expect(noteApplies(sheer, '#0c0c0c')).toBe(false);
    expect(noteApplies(sheer, '#212642')).toBe(false);
  });

  it('is shown on a thing of one colour, which has no other to compare with', () => {
    expect(noteApplies(sheer, null)).toBe(true);
  });

  it('leaves every other note where it is, whatever the colour', () => {
    expect(noteApplies('This product runs small. Consider ordering a size up.', '#0c0c0c')).toBe(true);
    expect(noteApplies('A light jacket for cool evenings.', '#0c0c0c')).toBe(true);
  });
});

describe('the price on a card', () => {
  const variant = (id: string, priceCents: number, unavailable = false) => ({ id, catalogVariantId: Number(id), label: `Size ${id}`, priceCents, ...(unavailable ? { unavailable: true as const } : {}) });
  const product = (variants: ReturnType<typeof variant>[]) => ShopProductSchema.parse({ id: '9', name: 'Thing', category: 'Stickers', image: null, variants });

  it('is the one price when every size costs the same', () => {
    expect(listPrice(product([variant('1', 2000), variant('2', 2000)]))).toEqual({ cents: 2000, from: false });
  });

  it('is the least, marked as from, when sizes differ', () => {
    expect(listPrice(product([variant('1', 600), variant('2', 550), variant('3', 700)]))).toEqual({ cents: 550, from: true });
  });

  it('goes by what can be bought', () => {
    expect(listPrice(product([variant('1', 400, true), variant('2', 550), variant('3', 550)]))).toEqual({ cents: 550, from: false });
  });
});

describe("the maker's points, for what is sold", () => {
  const mug = ['Ceramic', '11 oz mug dimensions: 3.8″ in height', '15 oz mug dimensions: 4.7″ in height', '20 oz mug dimensions: 4.3″ in height', 'Dishwasher and microwave safe'];

  it('leaves out a point about a size that is not sold', () => {
    expect(pointsOffered(mug, ['11 oz'])).toEqual(['Ceramic', '11 oz mug dimensions: 3.8″ in height', 'Dishwasher and microwave safe']);
    expect(pointsOffered(mug, ['11 oz', '15 oz'])).toHaveLength(4);
  });

  it('cuts a list of sizes to the ones sold', () => {
    expect(pointsOffered(['Vinyl', 'Sizes: 2″ × 2″ (5.1 × 5.1 cm), 3″ × 3″ (7.6 × 7.6 cm), 6″ × 6″ (15.2 × 15.2 cm)'], ['2″×2″', '3″×3″'])).toEqual(['Vinyl', 'Sizes: 2″ × 2″ (5.1 × 5.1 cm), 3″ × 3″ (7.6 × 7.6 cm)']);
  });

  it('keeps a measurement that is not a size of the thing', () => {
    const tote = ['1″ (2.5 cm) wide dual straps, 24.5″ (62.2 cm) length', '100% certified organic cotton'];
    expect(pointsOffered(tote, ['One size'])).toEqual(tote);
    expect(pointsOffered(['4.2 oz fabric'], ['S', 'M'])).toEqual(['4.2 oz fabric']);
  });
});

describe('which size a page opens on', () => {
  const variant = (id: string, size: string, priceCents: number, unavailable = false) => ({ id, catalogVariantId: Number(id), label: size, size, priceCents, ...(unavailable ? { unavailable: true as const } : {}) });
  const product = (category: string, variants: ReturnType<typeof variant>[]) => ShopProductSchema.parse({ id: '9', name: 'Thing', category, image: null, variants });

  it('asks for a size of clothes and opens on none', () => {
    const tee = product('Tees', [variant('1', 'S', 2000), variant('2', 'M', 2000)]);
    expect(asksForSize(tee)).toBe(true);
    expect(openingSize(tee, tee.variants)).toBeNull();
  });

  it('does not ask where there is only one size, or the thing is not worn', () => {
    expect(asksForSize(product('Tees', [variant('1', 'One size', 2000)]))).toBe(false);
    expect(asksForSize(product('Stickers', [variant('1', '2″×2″', 550), variant('2', '3″×3″', 600)]))).toBe(false);
  });

  it('opens anything else on the least dear size that can be had, as its card priced it', () => {
    const sticker = product('Stickers', [variant('1', '3″×3″', 600), variant('2', '2″×2″', 550), variant('3', '1″×1″', 400, true)]);
    expect(openingSize(sticker, sticker.variants)?.id).toBe('2');
    expect(listPrice(sticker).cents).toBe(550);
  });
});
