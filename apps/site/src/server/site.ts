import type { Refusal } from '@pooplessons/lessons';
import { waitUntil } from '@vercel/functions';
import { PUBLIC_SITE_URL } from 'astro:env/server';

/**
 * The address the site is served from, when it is fixed. In development it
 * is left to follow each request, so a production address in .env does not
 * send a laptop's sign-up or checkout to the live site.
 */
export function siteUrl(): string | undefined {
  return import.meta.env.DEV ? undefined : PUBLIC_SITE_URL || undefined;
}

/** The origin to build a link from: the fixed one, or the one this request came to. */
export function originFor(request: Request): string {
  return siteUrl() ?? new URL(request.url).origin;
}

export function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

/** An answer that says no. `code` is for the page to act on, `message` is for the person. */
export function refuse(code: string, message: string, status = 400): Response {
  return json({ code, message } satisfies Refusal, status);
}

/** A reason not to do what was asked, carried up to the route that answers. */
export class Refused extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = 'Refused';
  }

  response(): Response {
    return refuse(this.code, this.message, this.status);
  }
}

/**
 * Carries on with `work` after the answer has gone. On Vercel the function
 * is kept alive until it settles; the Node server stays up anyway. Nobody is
 * waiting to hear of a failure, so it is logged.
 */
export function afterResponse(work: Promise<unknown>, what: string): void {
  waitUntil(work.catch((error: unknown) => console.error(`${what} failed after the answer was sent.`, error)));
}
