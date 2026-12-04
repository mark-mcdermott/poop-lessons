import { z } from 'zod';
import { forAccount, readBody } from '../../../server/api';
import { askToKeep } from '../../../server/claim';
import { addressOf } from '../../../server/guests';

export const prerender = false;

const asked = z.object({ email: z.string().min(3).max(254) });

/**
 * A guest asks to keep what they did under an email address. A link is sent
 * to the address, and the answer is the same whoever's address it is.
 */
export const POST = forAccount(async (account, { request }) => {
  const { email } = await readBody(request, asked);
  await askToKeep(account, email, request, addressOf(request.headers));
  return { sent: true };
});
