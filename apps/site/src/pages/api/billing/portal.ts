import { forAccount } from '../../../server/api';
import { createPortalUrl } from '../../../server/billing';
import { originFor } from '../../../server/site';

export const prerender = false;

/** Where to send the account to change its card or end its plan: a page of Stripe's. */
export const POST = forAccount(async (account, { request }) => ({ url: await createPortalUrl(account, originFor(request)) }));
