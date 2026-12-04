import { forAccount } from '../../../server/api';
import { proPrice } from '../../../server/billing';

export const prerender = false;

/** What Pro costs, for saying so beside the button that buys it. Null when it cannot be said. */
export const GET = forAccount(async () => ({ price: await proPrice() }));
