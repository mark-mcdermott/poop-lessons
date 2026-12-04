import type { APIRoute } from 'astro';
import { openClaim } from '../../../server/claim';
import { originFor } from '../../../server/site';

export const prerender = false;

/** The link in a "keep your progress" email. Opening it makes the guest an account with that address and logs its opener in. */
export const GET: APIRoute = async ({ request, url }) => {
  try {
    return await openClaim(request, url.searchParams.get('token') ?? '');
  } catch (error) {
    console.error('A link to keep a guest\'s progress failed.', error);
    return Response.redirect(`${originFor(request)}/login/?link=failed`, 302);
  }
};
