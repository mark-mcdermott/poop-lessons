import {
  buildDefinePrompt,
  buildMathPrompt,
  defineRequestSchema,
  definesPerDayFor,
  explainMathRequestSchema,
  lookupOf,
  passageRound,
  passageRoundMath,
  readMathSymbols,
  tidyMeaning,
  type Definition,
  type MathLegend,
} from '@pooplessons/lessons';
import { eq } from 'drizzle-orm';
import { tierOf } from './billing';
import { ownedLesson } from './courses';
import { getDb } from './db';
import { segment } from './db/schema';
import { guestLimits } from './guests';
import { modelFor, type Model } from './llm';
import { consumeRateLimit, returnToQuota, takeFromQuota } from './rate-limit';
import type { SignedInUser } from './session';
import { Refused } from './site';

/** A stand-in for the model that says what words mean, for tests: nothing in a test reaches the network. Null puts the real one back. */
let standIn: Pick<Model, 'complete'> | null = null;
export function useDefineModel(model: Pick<Model, 'complete'> | null): void {
  standIn = model;
}

/**
 * What some words of a lesson mean, as that lesson uses them. The lesson is loaded here and the words must be in
 * it, so this answers about what somebody is reading and cannot be put to asking a model anything at all. It is
 * the quick, cheap model's job. Everybody has a number a day, set by whoever runs the site, and Pro has no limit.
 */
export async function defineInLesson(account: SignedInUser, lessonUuid: string, given: unknown): Promise<Definition> {
  const asked = defineRequestSchema.safeParse(given);
  const phrase = asked.success ? lookupOf(asked.data.text) : null;
  if (!phrase) throw new Refused('invalid', 'Mark a word or a short phrase to look it up.', 422);

  const { lesson: from, course: parent } = await ownedLesson(account, lessonUuid);
  const db = await getDb();
  const parts = await db.select({ body: segment.body }).from(segment).where(eq(segment.lessonId, from.id));
  const passage = passageRound(parts.map((part) => part.body), phrase);
  if (!passage) throw new Refused('not_found', 'Those words are not in this lesson.', 404);

  const { model, left, giveBack } = await spend(account);
  try {
    const { system, user } = buildDefinePrompt({ course: parent.title, lesson: from.title, passage, phrase });
    const means = tidyMeaning(await model.complete({ system, messages: [{ role: 'user', content: user }], maxTokens: 200 }));
    if (!means) throw new Error('The model said nothing.');
    return { name: phrase, means, left };
  } catch (error) {
    console.error('A look-up did not come back.', error);
    await giveBack();
    throw new Refused('define_failed', 'That did not come back. Try it again.', 502);
  }
}

/**
 * Takes one of the day's look-ups, or refuses. It is the last thing done before the model is asked, once nothing
 * else can refuse, and what it hands back puts the look-up back if no answer then comes: one is only spent on an
 * answer. A word's meaning and a formula's symbols are counted together, being the same small question.
 */
async function spend(account: SignedInUser): Promise<{ model: Pick<Model, 'complete'>; left: number | null; giveBack: () => Promise<void> }> {
  const perDay = definesPerDayFor(await tierOf(account.id), account.guest, await guestLimits());
  const model = standIn ?? modelFor('grader');
  if (!model) throw new Refused('no_writer', 'Words cannot be looked up yet: the site has no model key.', 503);
  if (!(await consumeRateLimit(String(account.id), '/site/define/user'))) {
    throw new Refused('slow_down', 'That is a lot of looking up. Try again in a few minutes.', 429);
  }
  if (perDay === null) return { model, left: null, giveBack: async () => undefined };
  const day = `define|${account.id}`;
  const left = perDay === 0 ? null : await takeFromQuota(day, perDay);
  if (left === null) {
    throw new Refused(
      'define_spent',
      account.guest ? "That is today's looking up. Keep your progress under an email address and there is more each day." : "That is today's looking up. There is more tomorrow, and Pro has no limit.",
      429,
    );
  }
  return { model, left, giveBack: () => returnToQuota(day).then(() => undefined, () => undefined) };
}

/**
 * What the symbols of one of a lesson's formulas stand for, as that lesson uses them. The formula must be one the
 * lesson sets apart, for the same reason a looked-up phrase must be in it.
 */
export async function explainMath(account: SignedInUser, lessonUuid: string, given: unknown): Promise<MathLegend> {
  const asked = explainMathRequestSchema.safeParse(given);
  if (!asked.success) throw new Refused('invalid', 'That is not a formula.', 422);
  const { lesson: from, course: parent } = await ownedLesson(account, lessonUuid);
  const db = await getDb();
  const parts = await db.select({ body: segment.body }).from(segment).where(eq(segment.lessonId, from.id));
  const passage = passageRoundMath(parts.map((part) => part.body), asked.data.math);
  if (!passage) throw new Refused('not_found', 'That formula is not in this lesson.', 404);

  const { model, left, giveBack } = await spend(account);
  try {
    const { system, user } = buildMathPrompt({ course: parent.title, lesson: from.title, passage, math: asked.data.math });
    const symbols = readMathSymbols(await model.complete({ system, messages: [{ role: 'user', content: user }], maxTokens: 600 }));
    if (!symbols) throw new Error('The model sent nothing that could be read.');
    return { symbols, left };
  } catch (error) {
    console.error("A formula's symbols did not come back.", error);
    await giveBack();
    throw new Refused('define_failed', 'That did not come back. Try it again.', 502);
  }
}
