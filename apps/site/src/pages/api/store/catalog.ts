import type { APIRoute } from 'astro';
import { getCatalog } from '../../../server/shop/catalog';
import { withCopy } from '../../../server/shop/copy';
import { shopReady } from '../../../server/shop/request';
import { json } from '../../../server/site';

export const prerender = false;

/** The catalog, with the shop's own lines about each thing, and whether an order can be taken right now. */
export const GET: APIRoute = async () => json({ ...withCopy(await getCatalog()), payments: await shopReady() });
