import { z } from 'zod';

// What to learn next, put beside the box a topic goes in so that the box is
// not a blank page. Most of what is offered comes from what the learner has
// already studied: more of it, and what lies next door. A little is from
// nowhere near, so that nobody is only ever offered more of the same.
//
// The arithmetic and the wording are here. Asking a model, and keeping what
// it said, are the site's.

/** How many topics are offered at once, and how many of those are from nowhere near what has been studied. */
export const SUGGESTED = 6;
export const WILD = 2;

/** One topic offered: where it came from, so a page can say so if it wants to. */
export interface Suggestion {
  topic: string;
  kind: 'related' | 'wildcard';
}

/** A course as this needs to know it: what it was about and how far its learner got. */
export interface Studied {
  topic: string;
  title: string;
  lessonsTotal: number;
  lessonsCompleted: number;
}

/**
 * The topics shown to somebody who has studied nothing yet. They are the six
 * on the front page, which shows them with a little picture each.
 */
export const STARTER_TOPICS = ['History of hip-hop', 'How black holes work', 'Sound design', 'The French Revolution', 'Spanish conjugations', 'AI side hustles'] as const;

/**
 * Topics from all over, for the few that are offered from nowhere near what
 * has been studied. Each is a thing that can be taught in short sittings, and
 * is named the way somebody would type it.
 */
export const WILDCARD_TOPICS = [
  'How bridges stay up',
  'Why the sky is blue',
  'The Roman Republic',
  'How vaccines work',
  'Reading sheet music',
  'How the stock market works',
  'Plate tectonics',
  'The history of the alphabet',
  'How airplanes fly',
  'Basic probability',
  'How coffee is made',
  'The Silk Road',
  'How the internet works',
  'Color theory',
  'How sleep works',
  'The printing press',
  'Bread baking science',
  'How elections work',
  'The periodic table',
  'How maps are made',
  'Ancient Egypt',
  'How batteries work',
  'Logical fallacies',
  'How tides work',
  'The Harlem Renaissance',
  'How cameras work',
  'Compound interest',
  'How bees make honey',
  'The Cold War',
  'How GPS works',
  'Musical scales',
  'How volcanoes work',
  'The history of jazz',
  'How memory works',
  'French pronunciation',
  'How skyscrapers are built',
  'Why money exists',
  'Why we dream',
  'How a bill becomes law',
  'The Renaissance',
] as const;

/**
 * How much a course counts for when deciding what to offer. A finished course
 * counts three times what one barely started does: finishing is the best sign
 * there is that its subject was liked, and leaving one early a hint that it
 * was not. One part way through counts in between, by how far it got. A course
 * with nothing finished in it still counts a little: it was asked for.
 */
export function interestIn(course: Studied): number {
  if (course.lessonsTotal <= 0) return 0.5;
  const done = Math.min(1, Math.max(0, course.lessonsCompleted / course.lessonsTotal));
  if (done >= 1) return 3;
  if (done === 0) return 0.5;
  return Math.round((1 + done) * 10) / 10;
}

/** The same topic, however it was typed: no capitals, no punctuation, no "the" or "how". */
function plain(topic: string): string {
  return topic
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\b(the|a|an|how|why|what|of|to|is|are|does|do)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whether a topic is one of these already, give or take how it is worded. */
function among(topic: string, others: readonly string[]): boolean {
  const mine = plain(topic);
  return mine === '' || others.some((other) => plain(other) === mine);
}

/**
 * Says what has been studied in a way that changes only when what should be
 * offered would: a course started, finished or removed. A lesson finished part
 * way through a course does not change it, so a model is not asked again after
 * every sitting.
 */
export function basisOf(courses: readonly Studied[]): string {
  return courses
    .map((course) => `${plain(course.title)}:${course.lessonsCompleted >= course.lessonsTotal && course.lessonsTotal > 0 ? 'done' : course.lessonsCompleted > 0 ? 'begun' : 'new'}`)
    .sort()
    .join('|');
}

export const SUGGESTER_SYSTEM_PROMPT =
  'You suggest what somebody might like to learn next on a site that teaches any subject in short sittings of about five minutes. You answer with JSON only.';

/** How many related topics a model is asked for: more than are shown, so that some can be thrown out and there are still enough. */
const ASKED_FOR = 8;

/** The prompt for what to learn next, given what has been studied and how much each counted for. */
export function buildSuggestionsPrompt(courses: readonly Studied[]): string {
  const weighed = courses
    .map((course) => ({ course, interest: interestIn(course) }))
    .sort((a, b) => b.interest - a.interest)
    // The most telling fifteen are plenty, and keep the prompt short for somebody with a long history.
    .slice(0, 15);
  return [
    'Suggest topics for this learner to study next.',
    '',
    'What they have studied, each with how much it should count (3 is a course they finished, 0.5 one they asked for and left):',
    ...weighed.map(({ course, interest }) => `- ${course.title} (asked for as "${course.topic}"): ${interest}`),
    '',
    `Give ${ASKED_FOR} topics.`,
    'Lean toward what counts most: most of the topics should follow from the courses with the highest numbers, and a course that counts 0.5 should lead to one topic at most.',
    'About half should go deeper into something they studied (a narrower part of it, or the next step after it). The rest should be next door to it: a neighboring subject somebody who liked that would likely enjoy.',
    'Never suggest a topic they have already studied, or the same thing in other words.',
    'Each topic is a short name, two to four words, written the way a person would type it into a search box, in American English, with only the first word and proper names capitalized. No colons, no questions, no "Introduction to".',
    'Each must be something that can be taught in a handful of five-minute sittings.',
    'Respond with JSON only, shaped as:',
    '{"topics": ["<topic>", "<topic>"]}',
  ].join('\n');
}

/** How many topics are offered at the end of a course, to carry on from it. */
export const FOLLOW_UPS = 3;

/** A course just finished, as the prompt for what follows it needs to know it. */
export interface Finished {
  topic: string;
  title: string;
  /** What each of its lessons was called, in order. */
  lessons: readonly string[];
}

/**
 * The prompt for what to study straight after a course: topics that carry on
 * from that one course, and not from everything the learner has done. A few
 * more are asked for than are shown, so that some can be thrown out.
 */
export function buildFollowUpsPrompt(finished: Finished, studied: readonly Studied[]): string {
  const others = studied.filter((course) => plain(course.title) !== plain(finished.title)).slice(0, 15);
  return [
    'Suggest what this learner should study next, now that they have finished a course.',
    '',
    `The course they just finished: ${finished.title} (asked for as "${finished.topic}"). Its lessons were:`,
    ...finished.lessons.map((title, at) => `${at + 1}. ${title}`),
    '',
    ...(others.length > 0 ? ['Other things they have studied, which must not be suggested again:', ...others.map((course) => `- ${course.title}`), ''] : []),
    'Give 5 topics, the best first. Every one must follow from the course they just finished.',
    'The first should be the natural next step: what a good teacher would teach straight after this course.',
    'The next two should go deeper into something this course only touched on. The last two should be next door: a neighboring subject somebody who liked this course would likely enjoy.',
    'Never suggest the course itself, one of its lessons, or anything they have already studied, in the same or other words.',
    'Each topic is a short name, two to four words, written the way a person would type it into a search box, in American English, with only the first word and proper names capitalized. No colons, no questions, no "Introduction to", no "Advanced" on its own in front of the same name.',
    'Each must be something that can be taught in a handful of five-minute sittings.',
    'Respond with JSON only, shaped as:',
    '{"topics": ["<topic>", "<topic>"]}',
  ].join('\n');
}

/** The shape a provider can be held to. */
export const SUGGESTIONS_JSON_SCHEMA = {
  type: 'object',
  properties: { topics: { type: 'array', items: { type: 'string' } } },
  required: ['topics'],
  additionalProperties: false,
} as const;

const repliedSchema = z.object({ topics: z.array(z.string()).max(40) });

/**
 * Reads what a model suggested and keeps what can be shown: a short name,
 * not something already studied, and not twice. What it gives back is in the
 * model's order, which is its order of how well each fits.
 */
export function parseSuggestions(raw: unknown, courses: readonly Studied[]): string[] {
  const studied = courses.flatMap((course) => [course.title, course.topic]);
  const kept: string[] = [];
  for (const said of repliedSchema.parse(raw).topics) {
    const topic = said.replace(/\s+/g, ' ').replace(/[.:;,!?]+$/, '').trim();
    if (topic.length < 3 || topic.length > 40) continue;
    if (among(topic, studied) || among(topic, kept)) continue;
    kept.push(topic);
  }
  return kept;
}

/** A source of numbers from 0 up to 1 that gives the same ones for the same seed. */
function numbersFrom(seed: string): () => number {
  let state = 2166136261;
  for (let at = 0; at < seed.length; at += 1) state = Math.imul(state ^ seed.charCodeAt(at), 16777619);
  return () => {
    state = Math.imul(state ^ (state >>> 15), 2246822507);
    state = Math.imul(state ^ (state >>> 13), 3266489909);
    state ^= state >>> 16;
    return (state >>> 0) / 4294967296;
  };
}

/**
 * Picks topics from nowhere near, leaving out anything already studied or
 * already offered. The same seed picks the same ones, so a page shows the
 * same few all day and different ones tomorrow.
 */
export function pickWildcards(count: number, seed: string, taken: readonly string[]): string[] {
  const next = numbersFrom(seed);
  const pool = WILDCARD_TOPICS.filter((topic) => !among(topic, taken));
  const picked: string[] = [];
  while (picked.length < count && pool.length > 0) {
    const [topic] = pool.splice(Math.floor(next() * pool.length), 1);
    if (topic) picked.push(topic);
  }
  return picked;
}

/**
 * What to offer: mostly topics that follow from what was studied, with a few
 * from nowhere near among them. With too few related topics to hand (a model
 * that failed, say) the rest are made up from nowhere near, so there are
 * always as many as were asked for. Somebody who has studied nothing gets
 * the front page's six.
 */
export function mixSuggestions(related: readonly string[], courses: readonly Studied[], seed: string): Suggestion[] {
  if (courses.length === 0) return STARTER_TOPICS.map((topic) => ({ topic, kind: 'wildcard' }));
  const studied = courses.flatMap((course) => [course.title, course.topic]);
  const near = related.filter((topic) => !among(topic, studied)).slice(0, SUGGESTED - WILD);
  const far = pickWildcards(SUGGESTED - near.length, seed, [...studied, ...near]);
  const mixed: Suggestion[] = near.map((topic) => ({ topic, kind: 'related' }));
  // The ones from nowhere near go among the others and not all at the end: third, and last.
  far.forEach((topic, index) => {
    const at = index === 0 ? Math.min(2, mixed.length) : mixed.length;
    mixed.splice(at, 0, { topic, kind: 'wildcard' });
  });
  return mixed;
}
