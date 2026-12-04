import { z } from 'zod';
import { forAccount, readBody } from '../../../server/api';
import { answerOffer } from '../../../server/merge';

export const prerender = false;

const said = z.object({ answer: z.enum(['learning', 'decline', 'purchases', 'cancel']) });

/**
 * The owner of an account says what to do about the guest whose browser they
 * logged in from: bring what was learned, leave it, bring what was bought,
 * or cancel the plan bought as that guest. Each is asked for by name.
 */
export const POST = forAccount(async (account, { request }) => {
  const { answer } = await readBody(request, said);
  await answerOffer(account, answer);
  return { done: true };
});
