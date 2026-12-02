import type { ShopProduct, ShopVariant } from '@pooplessons/shop';
import { useState } from 'react';

// Choosing which one of a product: a colour, if it comes in colours, and
// then a size. The shop's page and a product's own page choose the same way.

export interface Colour {
  name: string;
  /** "#rrggbb", when the catalog knows it. */
  code: string | null;
  /** The product in this colour, as a path on this site. */
  image: string | null;
}

/** The colours a product comes in, in the catalog's order. None for a thing of one colour: there is nothing to choose. */
export function coloursOf(product: ShopProduct): Colour[] {
  const seen = new Map<string, Colour>();
  for (const variant of product.variants) {
    if (variant.color && !seen.has(variant.color)) {
      seen.set(variant.color, { name: variant.color, code: variant.colorCode ?? null, image: variant.image ?? null });
    }
  }
  return seen.size > 1 ? [...seen.values()] : [];
}

/** What a size is called: its size if the catalog has one, else its whole label. */
export function sizeOf(variant: ShopVariant): string {
  return variant.size ?? variant.label;
}

export interface Choice {
  colours: Colour[];
  colour: Colour | null;
  setColour: (name: string) => void;
  /** The variants in the colour chosen: one for each size. */
  sizes: ShopVariant[];
  variant: ShopVariant;
  setVariant: (id: string) => void;
  /** The picture to show: the colour's own, or the product's. */
  image: string | null;
}

/** One product, and which one of it is chosen. It starts on black where there is black, as most pictures of a thing do. */
export function useChoice(product: ShopProduct): Choice | null {
  const colours = coloursOf(product);
  const [colourName, setColourName] = useState<string | null>(() => (colours.find((colour) => colour.name === 'Black') ?? colours[0])?.name ?? null);
  const [variantId, setVariantId] = useState<string | null>(null);

  const colour = colours.find((candidate) => candidate.name === colourName) ?? null;
  const sizes = colour ? product.variants.filter((variant) => variant.color === colour.name) : product.variants;
  const variant = sizes.find((candidate) => candidate.id === variantId) ?? sizes[0];
  if (!variant) return null;

  return {
    colours,
    colour,
    // Another colour keeps the size that was chosen, where that colour has it.
    setColour(name) {
      const same = product.variants.find((candidate) => candidate.color === name && sizeOf(candidate) === sizeOf(variant));
      setColourName(name);
      setVariantId(same?.id ?? null);
    },
    sizes,
    variant,
    setVariant: setVariantId,
    image: colour?.image ?? variant.image ?? product.image,
  };
}

/** Where a product's own page is. */
export function productUrl(product: ShopProduct): string {
  return `/shop/${product.slug ?? product.id}/`;
}

/** How many of a product, in any colour or size, a cart holds. */
export function countInCart(product: ShopProduct, lines: { variantId: string; quantity: number }[]): number {
  return lines.reduce((sum, line) => (product.variants.some((choice) => choice.id === line.variantId) ? sum + line.quantity : sum), 0);
}

/** A colour, as a dot to press. Dark for a light dot's edge would vanish on the card, so every dot has the same quiet edge. */
export const SWATCH_EDGE = 'rgb(58 36 22 / 0.35)';
