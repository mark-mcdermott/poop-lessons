import { isAdmin } from '../../../server/admin';
import { forAccount } from '../../../server/api';
import { guestConversion, guestDay, guestLimits, setGuestLimits } from '../../../server/guests';
import { Refused } from '../../../server/site';
import type { SignedInUser } from '../../../server/session';

export const prerender = false;

/** Only whoever runs the site. Anybody else is told there is nothing here, so the page gives nothing away. */
function runsTheSite(account: SignedInUser): void {
  if (!isAdmin(account)) throw new Refused('not_found', 'There is nothing here by that name.', 404);
}

/** What a guest may do as it stands, what all guests together have had today, and how many guests have gone on to an account and to Pro. */
export const GET = forAccount(async (account) => {
  runsTheSite(account);
  return { limits: await guestLimits(0), today: await guestDay(), conversion: await guestConversion() };
});

/** Sets what a guest may do. It takes effect within half a minute, on every server, with no deployment. */
export const PUT = forAccount(async (account, context) => {
  runsTheSite(account);
  const given: unknown = await context.request.json().catch(() => null);
  return { limits: await setGuestLimits(given), today: await guestDay(), conversion: await guestConversion() };
});
