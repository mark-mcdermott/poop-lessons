import type { APIRoute } from 'astro';
import { proPrice } from '../../../server/billing';
import { json } from '../../../server/site';

export const prerender = false;

/** What Pro costs, for saying so beside the button that buys it. Null when it cannot be said. Anybody may ask: a price is no secret, and somebody with no account may be about to buy. */
export const GET: APIRoute = async () => json({ price: await proPrice() });
