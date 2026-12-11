import type { ShopCatalog } from '@pooplessons/shop';

// What the shop says about each thing in its own voice: a college bookshop's, pleased with itself. The maker's
// own paragraph about a blank is the same for every shop that prints on it, and says nothing about what is
// printed. These lines replace that paragraph and nothing else. The facts under it (cloth, weight, measurements,
// care, where it is made) are still the maker's, word for word, and a product with no lines here keeps the
// maker's paragraph too. Nothing here states a fact about the goods that the maker's notes do not.
//
// They are kept on the server and sent with the catalog, like the products' own names, and not built into the pages.

const VINYL = 'Matte vinyl that shrugs off water, scratches and sun.';
// The sheets are another stock from the single stickers: glossy, and the maker rates them for indoors only.
const GLOSSY = 'A glossy finish, made for indoor life: laptops, notebooks and planners.';

const COPY: Record<string, string[]> = {
  'reading-professor-eco-tote-bag': [
    'Carry your books, your groceries and your academic reputation in one bag. The Professor is mid-chapter on the front and would rather not be disturbed.',
    'Organic cotton, with room for a full reading list.',
  ],
  'academic-crest-mug': [
    'The official drinking vessel of Poop Lessons University, with the crest on both sides so it faces the room whichever hand you favor.',
    'For coffee before a morning lecture and tea during late revision.',
  ],
  'throne-reading-mug': [
    'The Professor, reading where the best reading gets done, printed on both sides.',
    'A sturdy, glossy mug for the first coffee of the day and whatever you are studying alongside it.',
  ],
  'academic-crest-unisex-t-shirt': [
    'Look academically accomplished without the inconvenience of enrolling anywhere.',
    'A soft, lightweight tee with the Poop Lessons University crest worn small over the heart, the way a proper college shirt does it.',
  ],
  'know-your-shit-unisex-t-shirt': [
    "The University's unofficial motto, worn large, with the Professor giving your knowledge his thumbs-up.",
    'A soft, lightweight tee for lectures, laundry day and being right about things.',
  ],
  'know-your-shit-unisex-hoodie': [
    "The Professor's seal of approval on a soft, warm hoodie, with a pouch pocket and a hood for cold lecture halls.",
    'Wear it to study, to lounge, or to win an argument you came prepared for.',
  ],
  'academic-crest-unisex-hoodie': [
    'Look academically accomplished without the inconvenience of attending an actual university.',
    'A soft, cozy hoodie with the official Poop Lessons University crest. Perfect for studying, lounging and questionable bathroom reading habits.',
  ],
  'professor-poo-on-the-throne-sticker': ['The Professor on the throne with a good book, as a sticker. Put him on a laptop, a water bottle or the inside of a stall door.', VINYL],
  'professor-poo-napping-sticker': ['Even professors need a study break. The Professor asleep on the roll, for laptops, notebooks and anywhere a reminder to rest would help.', VINYL],
  'professor-poo-reading-sticker': ['The Professor, nose-deep in a book. For the laptop you study on, or the one you keep meaning to.', VINYL],
  'professor-poo-know-your-shit-stickers': ["The University's motto, with the Professor's thumbs-up. Stick it wherever you do your best thinking.", VINYL],
  'professor-poo-know-your-shit-stickers-small': ["The University's motto, with the Professor's thumbs-up, in the small cut: its lettering is set larger so it still reads at this size.", VINYL],
  'professor-poo-hobbies-sticker-sheet': [
    'Twelve Professors on one sheet, each off duty: at the easel, in the kitchen, out birdwatching, at the laptop. Proof that a scholar has a life outside the lecture hall.',
    'Every one is cut to peel off on its own, so a single sheet covers a laptop, a notebook and a planner with some to spare.',
    GLOSSY,
  ],
  'professor-poo-learning-sticker-sheet': [
    'Twelve Professors on one sheet, each hard at it: at the blackboard, puzzling it out, having the idea, taking a bow. One for every stage of learning something.',
    'Every one is cut to peel off on its own. Award them to yourself as you go, or to anybody who has earned one.',
    GLOSSY,
  ],
  'academic-crest-sticker': ["The official Poop Lessons University crest, for anything that could use some academic standing: a laptop, a flask, a rival's notebook.", VINYL],
};

/** The shop's own opening lines for a product, by the name its page goes by, or null to keep the maker's. */
export function copyFor(slug: string | undefined): string[] | null {
  return (slug && COPY[slug]) || null;
}

/** Every name there are lines for, so a test can tell when a product has been renamed out from under them. */
export const COPY_SLUGS = Object.keys(COPY);

/** The catalog as the page is told it: each product with the shop's own lines about it, where there are some. */
export function withCopy<T extends ShopCatalog>(catalog: T): T {
  return { ...catalog, products: catalog.products.map((product) => ({ ...product, ...(copyFor(product.slug) ? { intro: copyFor(product.slug)! } : {}) })) };
}
