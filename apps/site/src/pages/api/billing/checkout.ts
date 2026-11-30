import { forAccount } from '../../../server/api';
import { createCheckoutUrl } from '../../../server/billing';
import { originFor } from '../../../server/site';

export const prerender = false;

/** Where to send the account to buy Pro: a page of Stripe's. */
export const POST = forAccount(async (account, { request }) => ({ url: await createCheckoutUrl(account, originFor(request)) }));
