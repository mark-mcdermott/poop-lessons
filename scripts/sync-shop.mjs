#!/usr/bin/env node
// Reads the products of the Printful store, and the countries Printful
// delivers to, and writes the shop's catalog
// (packages/shop/data/shop.json), with a picture of each product, and of
// each colour it comes in, under apps/site/public/shop. It only reads from
// Printful.
//
//   pnpm shop:sync
//
// Needs PRINTFUL_API_KEY in apps/site/.env (and PRINTFUL_STORE_ID if the
// token can reach more than one store). Commit what it writes.

import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cutOut, withEdge } from './cut-out.mjs';
import { loadSiteEnv, printfulClient } from './printful-api.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const catalogPath = join(root, 'packages/shop/data/shop.json');
const imageDir = join(root, 'apps/site/public/shop');
const IMAGE_TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };

/** "45.00" becomes 4500. */
export function toCents(price) {
  const cents = Math.round(Number(price) * 100);
  if (!Number.isInteger(cents) || cents <= 0) throw new Error(`"${price}" is not a price`);
  return cents;
}

/** "Know Your Shit Unisex Hoodie" becomes "know-your-shit-unisex-hoodie", for the product's address. */
export function slugOf(name) {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

/** The shelf a product goes on, from its name and what Printful calls the blank it is printed on. */
const SHELVES = [
  ['Hoodies', /hoodie|sweatshirt|pullover/],
  ['Stickers', /sticker/],
  ['Tees', /t-shirt|tee\b|shirt/],
  ['Hats', /\bhat\b|\bcap\b|beanie/],
  ['Mugs', /\bmug\b|tumbler|bottle/],
  ['Bags', /\bbag\b|tote|backpack/],
];

export function shelfOf(name, typeName = '') {
  const words = `${name} ${typeName}`.toLowerCase();
  return SHELVES.find(([, pattern]) => pattern.test(words))?.[0] ?? 'Other';
}

/** The design itself, as it was sent to be printed, or null. For a flat thing such as a sticker it is the better picture: larger, and nothing but the thing. */
export function designOf(variant) {
  return (variant.files ?? []).find((file) => file.type === 'default')?.preview_url ?? null;
}

/** The picture to show of one variant: its design for a sticker, its mock-up for anything worn or held. */
export function pictureOf(productName, variant) {
  return shelfOf(productName) === 'Stickers' ? (designOf(variant) ?? mockupOf(variant)) : mockupOf(variant);
}

/** The mock-up Printful made of one variant, with the design on it, or null. */
export function mockupOf(variant) {
  return (variant.files ?? []).find((file) => file.type === 'preview')?.preview_url ?? null;
}

/** A measurement as it is written in a size guide: "27", or "34–37" for a range. */
function measured(entry) {
  if (entry.value != null && entry.value !== '') return String(entry.value);
  if (entry.min_value != null && entry.max_value != null) return `${entry.min_value}–${entry.max_value}`;
  return null;
}

/**
 * A product's size guide, from Printful's answer to GET /products/{id}/sizes:
 * the tables of measurements, in inches and in centimetres, for the sizes
 * that are for sale and no others. Nothing is worked out or rounded here.
 * What Printful measured is what is shown.
 */
export function toSizeGuide(answer, sizesForSale) {
  const wanted = new Set(sizesForSale);
  const kinds = { product_measure: 'garment', measure_yourself: 'body' };
  const tables = [];
  for (const table of answer?.size_tables ?? []) {
    const kind = kinds[table.type];
    if (!kind || (table.unit !== 'inches' && table.unit !== 'cm')) continue;
    const rows = [];
    for (const measurement of table.measurements ?? []) {
      const values = (measurement.values ?? [])
        .filter((entry) => wanted.has(entry.size))
        .flatMap((entry) => {
          const value = measured(entry);
          return value ? [{ size: entry.size, value }] : [];
        });
      if (measurement.type_label && values.length > 0) rows.push({ label: measurement.type_label, values });
    }
    if (rows.length > 0) tables.push({ kind, unit: table.unit, rows });
  }
  return tables;
}

/**
 * One product as the catalog holds it, from Printful's answer to
 * GET /store/products/{id}. Variants Printful is told to ignore are left out.
 *
 * `more` is what else was gathered about it, all of it optional: `blank` is
 * Printful's answer to GET /products/{id} for the garment it is printed on
 * (the colours' codes and the description come from there), `sizes` is its
 * answer to GET /products/{id}/sizes, and `pictures` maps a colour to the
 * path of its picture on this site.
 */
export function toCatalogProduct({ sync_product: product, sync_variants: variants }, image, more = {}) {
  const forSale = variants.filter((variant) => !variant.is_ignored);
  if (forSale.length === 0) throw new Error(`"${product.name}" has no variants for sale`);
  const colours = new Set(forSale.map((variant) => variant.color).filter(Boolean));
  const blankVariants = new Map((more.blank?.variants ?? []).map((variant) => [variant.id, variant]));
  const description = more.blank?.product?.description?.trim();
  const sizeGuide = toSizeGuide(more.sizes, [...new Set(forSale.map((variant) => variant.size).filter(Boolean))]);
  return {
    id: String(product.id),
    slug: slugOf(product.name) || String(product.id),
    name: product.name,
    image,
    category: shelfOf(product.name, more.blank?.product?.type_name),
    ...(description ? { description: description.slice(0, 4000) } : {}),
    ...(sizeGuide.length > 0 ? { sizeGuide } : {}),
    variants: forSale.map((variant) => {
      if (String(variant.currency).toUpperCase() !== 'USD') {
        throw new Error(`"${variant.name}" is priced in ${variant.currency}; the shop charges in USD`);
      }
      const parts = [colours.size > 1 ? variant.color : null, variant.size].filter(Boolean);
      const colourCode = blankVariants.get(variant.variant_id)?.color_code;
      // A variant's own picture first (a sticker may have artwork of its own at each size), then its colour's.
      const picture = more.pictures?.get(String(variant.id)) ?? (variant.color ? more.pictures?.get(variant.color) : null);
      return {
        id: String(variant.id),
        catalogVariantId: variant.variant_id,
        label: parts.length > 0 ? parts.join(' / ') : variant.name,
        priceCents: toCents(variant.retail_price),
        ...(variant.color ? { color: variant.color } : {}),
        ...(/^#[0-9a-f]{6}$/i.test(colourCode ?? '') ? { colorCode: colourCode.toLowerCase() } : {}),
        ...(variant.size ? { size: variant.size } : {}),
        ...(picture ? { image: picture } : {}),
        // Anything but "active" (discontinued, out of stock for good or for now) cannot be bought today.
        ...(variant.availability_status && variant.availability_status !== 'active' ? { unavailable: true } : {}),
      };
    }),
  };
}

/** Printful's country list as the catalog holds it, in alphabetical order. */
export function toCatalogCountries(countries) {
  return countries
    .map((country) => ({
      code: country.code,
      name: country.name,
      states: (country.states ?? []).map((state) => ({ code: state.code, name: state.name })),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** The pictures this run has saved, so that the ones it has not can be cleared away after it. */
const saved = new Set();

/** Fetches a picture, saves it beside the site's other files under `name`, and returns its path there. Null when there is none to be had. */
async function savePicture(url, name, what, sticker = false, standing = false) {
  if (!url) return null;
  // A picture that will not come is done without: the shop has the product's own to fall back on.
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) }).catch((error) => {
    console.warn(`sync-shop: no picture for ${what}: ${error.message}`);
    return null;
  });
  if (!response) return null;
  const extension = IMAGE_TYPES[response.headers.get('content-type')?.split(';')[0] ?? ''];
  if (!response.ok || !extension) {
    console.warn(`sync-shop: no usable picture for ${what} (${response.status})`);
    return null;
  }
  const bytes = await response.arrayBuffer().catch(() => null);
  if (!bytes) {
    console.warn(`sync-shop: the picture for ${what} stopped part way`);
    return null;
  }
  // Every picture is kept the same way: its ground taken off, as a WebP. One that will not be read is done without.
  // A sticker's is also given the white edge the real one is cut with, when its artwork has none of its own.
  const cut = await cutOut(bytes, { shadow: standing })
    .then((picture) => (sticker ? withEdge(picture) : picture))
    .catch((error) => {
      console.warn(`sync-shop: the picture for ${what} could not be read: ${error.message}`);
      return null;
    });
  if (!cut) return null;
  mkdirSync(imageDir, { recursive: true });
  writeFileSync(join(imageDir, `${name}.webp`), cut);
  saved.add(`${name}.webp`);
  return `/shop/${name}.webp`;
}

/** A picture for each colour a product comes in: the mock-up of the first variant in that colour. */
async function colourPictures({ sync_product: product, sync_variants: variants }) {
  const pictures = new Map();
  const sticker = shelfOf(product.name) === 'Stickers';
  // A mug is photographed standing on the ground, and its shadow there goes with the ground.
  const standing = shelfOf(product.name) === 'Mugs';
  // A sticker's picture is its artwork, and its sizes need not share one: a small one may drop lettering that
  // would not be read at that size. So a sticker is kept a picture for each artwork it has, and every variant is
  // told which is its own. The first keeps the name the colour's picture always had.
  const byDesign = new Map();
  for (const variant of variants.filter((entry) => !entry.is_ignored && entry.color)) {
    const from = pictureOf(product.name, variant);
    if (sticker && from) {
      if (!byDesign.has(from)) {
        const first = byDesign.size === 0;
        const name = first ? `${product.id}-${slugOf(variant.color)}` : `${product.id}-${slugOf(variant.color)}-${slugOf(variant.size ?? String(variant.id))}`;
        byDesign.set(from, await savePicture(from, name, `"${product.name}" at ${variant.size ?? variant.color}`, true));
      }
      const kept = byDesign.get(from);
      if (kept) pictures.set(String(variant.id), kept);
      if (!pictures.has(variant.color)) pictures.set(variant.color, kept);
      continue;
    }
    if (pictures.has(variant.color)) continue;
    const kept = await savePicture(from, `${product.id}-${slugOf(variant.color)}`, `"${product.name}" in ${variant.color}`, sticker, standing);
    // Kept even when there is none, so the next variant in this colour is not asked for again.
    pictures.set(variant.color, kept);
  }
  return pictures;
}

/** What Printful says about the blank a product is printed on. Not having it is not a reason to stop: the shop sells without it. */
async function blankOf(printful, { sync_variants: variants }, known) {
  const blankId = variants.find((variant) => variant.product?.product_id)?.product?.product_id;
  if (!blankId) return null;
  if (!known.has(blankId)) {
    known.set(
      blankId,
      await printful(`/products/${blankId}`).catch((error) => {
        console.warn(`sync-shop: nothing more about blank ${blankId}: ${error.message}`);
        return null;
      }),
    );
  }
  return known.get(blankId);
}

/** Printful's size guide for the blank a product is printed on, in both units. A sticker has none, and that is not a reason to stop. */
async function sizesOf(printful, { sync_variants: variants }, known) {
  const blankId = variants.find((variant) => variant.product?.product_id)?.product?.product_id;
  if (!blankId) return null;
  if (!known.has(blankId)) {
    known.set(
      blankId,
      await printful(`/products/${blankId}/sizes?unit=inches,cm`).catch((error) => {
        console.warn(`sync-shop: no size guide for blank ${blankId}: ${error.message}`);
        return null;
      }),
    );
  }
  return known.get(blankId);
}

async function main() {
  loadSiteEnv();
  const printful = printfulClient({ token: process.env.PRINTFUL_API_KEY, storeId: process.env.PRINTFUL_STORE_ID });

  const listed = await printful('/store/products?limit=100');
  const products = [];
  const blanks = new Map();
  const guides = new Map();
  for (const entry of listed.filter((product) => !product.is_ignored)) {
    const detail = await printful(`/store/products/${entry.id}`);
    const flat = shelfOf(detail.sync_product.name) === 'Stickers' ? designOf(detail.sync_variants.find((variant) => !variant.is_ignored) ?? {}) : null;
    const picture = await savePicture(flat ?? detail.sync_product.thumbnail_url, String(detail.sync_product.id), `"${detail.sync_product.name}"`, flat !== null, shelfOf(detail.sync_product.name) === 'Mugs');
    products.push(
      toCatalogProduct(detail, picture, {
        blank: await blankOf(printful, detail, blanks),
        sizes: await sizesOf(printful, detail, guides),
        pictures: await colourPictures(detail),
      }),
    );
  }

  // Pictures from an earlier sync that this one did not save again belong to nothing now. Folders are left alone:
  // the extra pictures of a product are kept in one, and are not Printful's.
  if (existsSync(imageDir)) {
    for (const file of readdirSync(imageDir)) {
      if (!saved.has(file) && statSync(join(imageDir, file)).isFile()) rmSync(join(imageDir, file));
    }
  }

  // Two products of one name would share an address: the later one gets its id on the end.
  const taken = new Set();
  for (const product of products) {
    if (taken.has(product.slug)) product.slug = `${product.slug}-${product.id}`;
    taken.add(product.slug);
  }

  const countries = toCatalogCountries(await printful('/countries'));
  const catalog = { syncedAt: new Date().toISOString(), countries, products };
  writeFileSync(catalogPath, `${JSON.stringify(catalog)}\n`);

  for (const product of products) {
    console.log(`sync-shop: ${product.name} (${product.id})`);
    for (const variant of product.variants) {
      console.log(`  ${variant.label.padEnd(16)} ${(variant.priceCents / 100).toFixed(2)} USD  variant ${variant.id}`);
    }
  }
  console.log(
    `sync-shop: wrote ${products.length} product(s) and ${countries.length} countries to packages/shop/data/shop.json`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`sync-shop: ${error.message}`);
    process.exit(1);
  });
}
