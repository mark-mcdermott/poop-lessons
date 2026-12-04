import { forAccount } from '../../../server/api';
import { adoptPurchase } from '../../../server/merge';

export const prerender = false;

/** Adds a Pro that was bought with no account, at this account's own proved address, to the account. Asked for by its owner, logged in. */
export const POST = forAccount(async (account) => {
  await adoptPurchase(account);
  return { added: true };
});
