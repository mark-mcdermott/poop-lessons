import {
  basisOf,
  buildSuggestionsPrompt,
  dayOf,
  extractJson,
  mixSuggestions,
  parseSuggestions,
  SUGGESTER_SYSTEM_PROMPT,
  SUGGESTIONS_JSON_SCHEMA,
  type Studied,
  type Suggestion,
} from '@pooplessons/lessons';
import { eq } from 'drizzle-orm';
import { listCourses } from './courses';
import { getDb } from './db';
import { learner, suggestion } from './db/schema';
import { modelFor } from './llm';
import type { SignedInUser } from './session';

/** Asks what might be studied next. Gives the topics and who named them, or null when there is nobody to ask. It throws when the asking fails. */
export type Suggester = (courses: Studied[]) => Promise<{ topics: string[]; model: string } | null>;

let suggester: Suggester = async (courses) => {
  const model = modelFor('suggest');
  if (!model) return null;
  const raw = await model.complete({
    system: SUGGESTER_SYSTEM_PROMPT,
    messages: [{ role: 'user', content: buildSuggestionsPrompt(courses) }],
    maxTokens: 300,
    jsonSchema: SUGGESTIONS_JSON_SCHEMA,
    effort: 'low',
  });
  return { topics: parseSuggestions(JSON.parse(extractJson(raw)), courses), model: model.name };
};

/** Puts another suggester in, for tests. Gives back the one that was there. */
export function useSuggester(another: Suggester): Suggester {
  const was = suggester;
  suggester = another;
  return was;
}

/** How long an asking that failed is left alone before a model is asked again. A dashboard that is opened often must not hammer a model that is down. */
const TRY_AGAIN_AFTER_MS = 60 * 60 * 1000;

/**
 * What to offer a learner beside the box a topic goes in: mostly topics that
 * follow from what they have studied, with a few from nowhere near.
 *
 * A model names the ones that follow, and is asked only when what has been
 * studied has changed since it last was: a course started, finished or
 * removed. What it said is kept. The few from nowhere near cost nothing, and
 * are picked afresh each day. With no model, or one that fails, every topic
 * is from nowhere near: this always answers and never throws for want of a
 * model.
 */
export async function suggestionsFor(account: SignedInUser, now: Date = new Date()): Promise<Suggestion[]> {
  const courses: Studied[] = (await listCourses(account)).map(({ topic, title, lessonsTotal, lessonsCompleted }) => ({ topic, title, lessonsTotal, lessonsCompleted }));
  const db = await getDb();
  const [{ zone } = { zone: null }] = await db.select({ zone: learner.timeZone }).from(learner).where(eq(learner.userId, account.id));
  // The same few from nowhere near all day, where the learner is, and others tomorrow.
  const seed = `${account.uuid}:${dayOf(now, zone)}`;
  if (courses.length === 0) return mixSuggestions([], courses, seed);

  const basis = basisOf(courses);
  const [kept] = await db.select().from(suggestion).where(eq(suggestion.userId, account.id));
  const current = kept && kept.basis === basis;
  // Kept topics are good for as long as what they were made from has not changed. An asking that came to nothing
  // is tried again, but not until a while has gone by.
  if (current && (kept.topics.length > 0 || now.getTime() - kept.updatedAt.getTime() < TRY_AGAIN_AFTER_MS)) {
    return mixSuggestions(kept.topics, courses, seed);
  }

  let said: Awaited<ReturnType<Suggester>> = null;
  try {
    said = await suggester(courses);
  } catch (error) {
    console.error('Topics to study next were not suggested.', error);
  }
  const topics = said?.topics ?? [];
  // Kept even when empty, with when it was tried, so that the next visit does not ask straight away again.
  const row = { topics, basis, model: said?.model ?? null, updatedAt: now };
  await db
    .insert(suggestion)
    .values({ userId: account.id, ...row })
    .onConflictDoUpdate({ target: suggestion.userId, set: row });
  return mixSuggestions(topics, courses, seed);
}
