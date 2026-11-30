import type { APIContext, APIRoute } from 'astro';
import type { z } from 'zod';
import { resolveUser, type SignedInUser } from './session';
import { json, refuse, Refused } from './site';

/** The body of a request, checked against a schema. Anything else is refused. */
export async function readBody<Schema extends z.ZodType>(request: Request, schema: Schema): Promise<z.infer<Schema>> {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) throw new Refused('bad_request', 'That request is not one this site understands.', 400);
  return parsed.data;
}

/**
 * A route for a logged-in account. Who is asking is settled before `answer`
 * runs, what `answer` gives back is sent as JSON, and a `Refused` thrown
 * anywhere under it becomes the refusal it describes.
 */
export function forAccount(answer: (account: SignedInUser, context: APIContext) => Promise<unknown>, status = 200): APIRoute {
  return async (context) => {
    try {
      const account = await resolveUser(context.request);
      if (!account) return refuse('signed_out', 'Log in first.', 401);
      const body = await answer(account, context);
      return body instanceof Response ? body : json(body, status);
    } catch (error) {
      if (error instanceof Refused) return error.response();
      console.error(`${context.request.method} ${context.url.pathname} failed.`, error);
      return refuse('failed', 'Something went wrong on our side. Try again.', 500);
    }
  };
}

/** The uuid in a route's address, or a refusal when it is not one. */
export function idParam(context: APIContext): string {
  const id = context.params.id ?? '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    throw new Refused('not_found', 'There is nothing here by that name.', 404);
  }
  return id;
}
