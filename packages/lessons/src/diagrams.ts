import { z } from 'zod';

// Pictures of what a lesson is about.
//
// A model is not asked to draw. It is asked what the picture holds: which
// kind it is, and the few words that go on it. The site does the drawing, the
// same way every time, so a diagram always looks like the rest of the site,
// always fits a phone, and no model's markup is ever put on a page. It is also
// harder to get wrong: choosing five labels is a smaller job than drawing.
//
// In a lesson's text a diagram is a fenced block marked `diagram` with this
// JSON in it. One that does not parse is left out, and the lesson reads on
// without it.

/** The longest a label may be. Longer ones are cut, not refused: a diagram with a long label is still a diagram. */
const LABEL = 80;
const label = z.string().trim().min(1).transform((text) => text.slice(0, LABEL));
const title = z.string().trim().optional().catch(undefined);

/** Things piled one on another, the top one first: a call stack, the layers of a network, of soil, of a cake. */
const stack = z.object({ kind: z.literal('stack'), title, items: z.array(label).min(2).max(8) });

/** Steps that follow one another, each leading to the next. */
const flow = z.object({ kind: z.literal('flow'), title, steps: z.array(label).min(2).max(7) });

/** Things that happened, in the order they did. */
const timeline = z.object({
  kind: z.literal('timeline'),
  title,
  events: z.array(z.object({ when: label, what: label })).min(2).max(8),
});

/** Two or three things set side by side, a row for each way they are compared. */
const compare = z
  .object({
    kind: z.literal('compare'),
    title,
    columns: z.array(label).min(2).max(3),
    rows: z.array(z.object({ label, values: z.array(z.string().trim().transform((text) => text.slice(0, LABEL))) })).min(1).max(7),
  })
  // A row with too few values, or too many, belongs to some other table.
  .refine((table) => table.rows.every((row) => row.values.length === table.columns.length));

/** Numbered places with something in each: the cells of memory, the squares of a board, the slots of an array. */
const grid = z.object({
  kind: z.literal('grid'),
  title,
  cells: z.array(z.object({ label, value: z.string().trim().transform((text) => text.slice(0, 24)) })).min(2).max(16),
});

/** A few amounts, to be seen against each other. */
const bars = z.object({
  kind: z.literal('bars'),
  title,
  /** What the numbers count, said after each: "%", "ms", "million". */
  unit: z.string().trim().max(16).optional().catch(undefined),
  bars: z.array(z.object({ label, value: z.number().finite().nonnegative() })).min(2).max(8),
});

/**
 * Things in a row with arrows from some of them to others: the words of a sentence and which words each one looks
 * to, who passes to whom, which town trades with which. An arrow may be marked strong, to stand out from the rest.
 * `from` and `to` count the items from 0.
 */
const links = z
  .object({
    kind: z.literal('links'),
    title,
    /** A word or two each: they stand side by side, so they are held shorter than other labels. */
    items: z.array(z.string().trim().min(1).transform((text) => text.slice(0, 24))).min(2).max(10),
    links: z.array(z.object({ from: z.number().int().nonnegative(), to: z.number().int().nonnegative(), strong: z.boolean().optional().catch(undefined) })).min(1).max(12),
  })
  // An arrow to nothing, or from a thing to itself, belongs to some other picture.
  .refine((drawn) => drawn.links.every((link) => link.from < drawn.items.length && link.to < drawn.items.length && link.from !== link.to));

export const diagramSchema = z.union([stack, flow, timeline, compare, grid, bars, links]);
export type Diagram = z.infer<typeof diagramSchema>;
export const DIAGRAM_KINDS = ['stack', 'flow', 'timeline', 'compare', 'grid', 'bars', 'links'] as const;

/** The diagram a fenced block describes, or null when it describes none that can be drawn. */
export function parseDiagram(text: string): Diagram | null {
  try {
    const parsed = diagramSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** What a diagram shows, in words, for somebody who cannot see it. */
export function describeDiagram(diagram: Diagram): string {
  const named = diagram.title ? `${diagram.title}: ` : '';
  switch (diagram.kind) {
    case 'stack':
      return `${named}a stack, from the top down: ${diagram.items.join('; ')}.`;
    case 'flow':
      return `${named}steps in order: ${diagram.steps.join(', then ')}.`;
    case 'timeline':
      return `${named}a timeline: ${diagram.events.map((event) => `${event.when}, ${event.what}`).join('; ')}.`;
    case 'compare':
      return `${named}a comparison of ${diagram.columns.join(' and ')}.`;
    case 'grid':
      return `${named}${diagram.cells.map((cell) => `${cell.label} holds ${cell.value || 'nothing'}`).join('; ')}.`;
    case 'bars':
      return `${named}${diagram.bars.map((bar) => `${bar.label} ${bar.value}${diagram.unit ? ` ${diagram.unit}` : ''}`).join('; ')}.`;
    case 'links':
      return `${named}${diagram.items.join(', ')}. ${diagram.links.map((link) => `"${diagram.items[link.from]}" points ${link.strong ? 'strongly ' : ''}to "${diagram.items[link.to]}"`).join('; ')}.`;
  }
}

/** How a diagram is asked for, as lines for a prompt. */
export const DIAGRAM_GUIDANCE = [
  'Diagrams:',
  '- When an idea has a SHAPE (things stacked, steps in order, events in time, two things side by side, numbered places with something in each, a few amounts to compare, things in a row with arrows from some to others), show it with a diagram at the point in the body where it is explained. Most lessons on technical, scientific or historical subjects have one such idea. An idea with no shape gets no diagram: never add one for decoration.',
  '- A diagram is a fenced block marked diagram, on lines of its own, holding ONE JSON object and nothing else. You say what is in it; it is drawn for you. The kinds:',
  '  ```diagram\n  {"kind":"stack","title":"The call stack","items":["top item","next","bottom item"]}\n  ```',
  '  {"kind":"flow","title":"...","steps":["first","then","then"]}',
  '  {"kind":"timeline","title":"...","events":[{"when":"1789","what":"..."}]}',
  '  {"kind":"compare","title":"...","columns":["A","B"],"rows":[{"label":"Speed","values":["fast","slow"]}]}',
  '  {"kind":"grid","title":"...","cells":[{"label":"0","value":"42"}]}',
  '  {"kind":"bars","title":"...","unit":"%","bars":[{"label":"...","value":12}]}',
  '  {"kind":"links","title":"What \\"it\\" looks to","items":["The","cat","sat","because","it","was","tired"],"links":[{"from":4,"to":1,"strong":true},{"from":4,"to":6}]}',
  '- "links" is for a row of things and what each points to: the words of a sentence and which words one of them draws on, who hands to whom. Its items are a word or two each, ten at most; "from" and "to" count the items from 0; "strong" marks the arrow that matters most. Use it whenever a lesson is about how the words of a sentence relate to one another.',
  '- Labels are a few words each. Every label and number in a diagram must be true and must agree with the text beside it. The text must still make sense to somebody who cannot see the diagram.',
];
