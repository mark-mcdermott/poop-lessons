import { openingSize, type ShopProduct, type ShopVariant } from '@pooplessons/shop';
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
  /** The one that would go in the cart, or null while a size has still to be chosen. */
  variant: ShopVariant | null;
  setVariant: (id: string) => void;
  /** What it costs: the chosen one's price, or the least in this colour while none is chosen. */
  priceCents: number;
  /** True while none is chosen and the sizes in this colour do not all cost the same, so the price is where they start. */
  priceFrom: boolean;
  /** The size asked for, which may be one this colour cannot supply. Null until one is picked. */
  size: string | null;
  /** The picture to show: the chosen size's own, the colour's, or the product's. */
  image: string | null;
}

/**
 * One product, and which one of it is chosen. It starts on the colour asked
 * for, if one was and the product comes in it; else on black where there is
 * black, as most pictures of a thing do; else on its first.
 *
 * The size chosen is kept as a size, not as a variant, so that it carries
 * over when the colour changes. Where the new colour does not have that size,
 * or has it but cannot supply it, nothing is chosen and the shopper is asked.
 */
export function useChoice(product: ShopProduct, wanted?: string | null): Choice | null {
  const colours = coloursOf(product);
  const first = colours.find((colour) => colour.name === wanted) ?? colours.find((colour) => colour.name === 'Black') ?? colours[0];
  const [colourName, setColourName] = useState<string | null>(first?.name ?? null);
  const colour = colours.find((candidate) => candidate.name === colourName) ?? null;
  const sizes = colour ? product.variants.filter((variant) => variant.color === colour.name) : product.variants;
  // Clothes open with no size chosen, since nobody's size is the first on the list. Anything else opens on its least dear.
  const [size, setSize] = useState<string | null>(() => {
    const open = openingSize(product, sizes);
    return open ? sizeOf(open) : null;
  });
  if (sizes.length === 0) return null;

  const variant = sizes.find((candidate) => sizeOf(candidate) === size && !candidate.unavailable) ?? null;
  return {
    colours,
    colour,
    setColour: setColourName,
    sizes,
    variant,
    setVariant(id) {
      const chosen = sizes.find((candidate) => candidate.id === id);
      if (chosen && !chosen.unavailable) setSize(sizeOf(chosen));
    },
    priceCents: variant ? variant.priceCents : Math.min(...sizes.map((candidate) => candidate.priceCents)),
    priceFrom: !variant && new Set(sizes.map((candidate) => candidate.priceCents)).size > 1,
    size,
    // A size may have artwork of its own (a small sticker's lettering is set larger, to be read at that size), so the chosen one's picture comes first.
    image: variant?.image ?? colour?.image ?? sizes[0]!.image ?? product.image,
  };
}

/** Where a product's own page is, opening on a colour if one is named. */
export function productUrl(product: ShopProduct, colour?: string | null): string {
  const page = `/shop/${product.slug ?? product.id}/`;
  return colour ? `${page}?color=${encodeURIComponent(colour)}` : page;
}

/** How many of a product, in any colour or size, a cart holds. */
export function countInCart(product: ShopProduct, lines: { variantId: string; quantity: number }[]): number {
  return lines.reduce((sum, line) => (product.variants.some((choice) => choice.id === line.variantId) ? sum + line.quantity : sum), 0);
}
