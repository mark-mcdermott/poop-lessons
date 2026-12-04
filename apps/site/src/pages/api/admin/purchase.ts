import { z } from 'zod';
import { isAdmin } from '../../../server/admin';
import { forAccount, readBody } from '../../../server/api';
import { moveForSupport } from '../../../server/merge';
import { Refused } from '../../../server/site';

export const prerender = false;

const asked = z.object({ purchaseEmail: z.string().min(3).max(254), accountEmail: z.string().min(3).max(254) });

/**
 * For whoever runs the site, and nobody else: moves a Pro bought with no
 * account to an account, for a buyer who wrote in and has shown the purchase
 * is theirs. It is the way back for somebody who lost the browser they
 * bought in.
 */
export const POST = forAccount(async (account, { request }) => {
  if (!isAdmin(account)) throw new Refused('not_found', 'There is nothing here by that name.', 404);
  const { purchaseEmail, accountEmail } = await readBody(request, asked);
  await moveForSupport(purchaseEmail, accountEmail);
  return { moved: true };
});
