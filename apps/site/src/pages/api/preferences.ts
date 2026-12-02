import { preferencesRequestSchema } from '@pooplessons/lessons';
import { forAccount, readBody } from '../../server/api';
import { chooseDepth } from '../../server/courses';

export const prerender = false;

/** Keeps how an account likes its lessons written. It holds for every lesson written from here on. */
export const POST = forAccount(async (account, { request }) => {
  const { depth } = await readBody(request, preferencesRequestSchema);
  await chooseDepth(account.id, depth);
  return { depth };
});
