import { preferencesRequestSchema } from '@pooplessons/lessons';
import { forAccount, readBody } from '../../server/api';
import { chooseDepth } from '../../server/courses';
import { chooseTimeZone } from '../../server/rewards';

export const prerender = false;

/**
 * Keeps what an account has said about itself: how it likes its lessons
 * written, which holds for every lesson written from here on, and the time
 * zone its days are counted in, which its browser says for it.
 */
export const POST = forAccount(async (account, { request }) => {
  const { depth, timeZone } = await readBody(request, preferencesRequestSchema);
  if (depth) await chooseDepth(account.id, depth);
  if (timeZone) await chooseTimeZone(account.id, timeZone);
  return { depth, timeZone };
});
