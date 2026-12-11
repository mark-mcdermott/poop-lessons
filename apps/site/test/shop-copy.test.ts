import { ShopCatalogSchema } from '@pooplessons/shop';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { COPY_SLUGS, copyFor, withCopy } from '../src/server/shop/copy';

describe("the shop's own lines about its goods", () => {
  it('has lines for every product on the shelves, under the name its page goes by', () => {
    const shop = ShopCatalogSchema.parse(JSON.parse(readFileSync(new URL('../../../packages/shop/data/shop.json', import.meta.url), 'utf8')));
    for (const product of shop.products) expect(copyFor(product.slug), product.name).not.toBeNull();
    // And none left behind for a product that is gone or renamed.
    expect(COPY_SLUGS.filter((slug) => !shop.products.some((product) => product.slug === slug))).toEqual([]);
  });

  it('keeps the maker\'s paragraph for a product it has no lines for', () => {
    expect(copyFor('something-new')).toBeNull();
    expect(copyFor(undefined)).toBeNull();
  });

  it('puts the lines on each product as the catalog is answered, and leaves the catalog as it was', () => {
    const shop = ShopCatalogSchema.parse(JSON.parse(readFileSync(new URL('../../../packages/shop/data/shop.json', import.meta.url), 'utf8')));
    const answered = withCopy(shop);
    expect(answered.products.every((product) => (product.intro?.length ?? 0) > 0)).toBe(true);
    expect(shop.products.some((product) => 'intro' in product)).toBe(false);
  });
});
