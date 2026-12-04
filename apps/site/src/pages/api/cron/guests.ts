import type { APIRoute } from 'astro';
import { CRON_SECRET } from 'astro:env/server';
import { timingSafeEqual } from 'node:crypto';
import { clearIdleGuests } from '../../../server/guests';
import { json, refuse } from '../../../server/site';

export const prerender = false;

/**
 * Clears out guests who never came back. Vercel asks for this once a day (see
 * vercel.json) and proves it is Vercel with the secret; anybody else is told
 * there is nothing here. With no secret set, nobody can run it.
 */
export const GET: APIRoute = async ({ request }) => {
  const sent = Buffer.from(request.headers.get('authorization') ?? '');
  const wanted = Buffer.from(`Bearer ${CRON_SECRET ?? ''}`);
  if (!CRON_SECRET || sent.length !== wanted.length || !timingSafeEqual(sent, wanted)) return refuse('not_found', 'There is nothing here by that name.', 404);
  return json({ cleared: await clearIdleGuests() });
};
