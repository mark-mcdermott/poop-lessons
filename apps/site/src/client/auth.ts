import { anonymousClient, magicLinkClient } from 'better-auth/client/plugins';
import { createAuthClient } from 'better-auth/react';
import { IN_APP, SERVER, session } from './server';

/** The header Better Auth's bearer plug-in answers a log-in with. */
const TOKEN_HEADER = 'set-auth-token';
const ENDS_SESSION = /\/(sign-out|delete-user)$/;

/**
 * Better Auth's client. On the website it talks to /api/auth here and the
 * session is a cookie the server sets. In a phone app it talks to the
 * website, keeps the token a log-in is answered with, and sends that in
 * place of the cookie.
 */
/** Beginning as a guest, and logging in by a link with no password. */
const plugins = [anonymousClient(), magicLinkClient()];

export const auth = IN_APP
  ? createAuthClient({
      plugins,
      baseURL: SERVER,
      fetchOptions: {
        credentials: 'omit',
        auth: { type: 'Bearer', token: () => session.get() ?? undefined },
        onSuccess: ({ request, response }) => {
          const issued = response.headers.get(TOKEN_HEADER);
          if (issued) session.set(issued);
          else if (ENDS_SESSION.test(new URL(request.url).pathname)) session.set(null);
        },
      },
    })
  : createAuthClient({ plugins });
