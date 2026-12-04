import type { APIRoute } from 'astro';
import { z } from 'zod';
import { readBody } from '../../server/api';
import { sendWayIn } from '../../server/claim';
import { addressOf } from '../../server/guests';
import { json, refuse, Refused } from '../../server/site';

export const prerender = false;

const asked = z.object({ email: z.string().min(3).max(254) });

/**
 * The way in by email, for anybody: a link is sent to the address given. It
 * logs in to an account, or makes a guest's purchase an account, or makes a
 * new one, and the answer does not say which.
 */
export const POST: APIRoute = async ({ request }) => {
  try {
    const { email } = await readBody(request, asked);
    await sendWayIn(email, request, addressOf(request.headers));
    return json({ sent: true });
  } catch (error) {
    if (error instanceof Refused) return error.response();
    console.error('POST /api/link failed.', error);
    return refuse('failed', 'Something went wrong on our side. Try again.', 500);
  }
};
