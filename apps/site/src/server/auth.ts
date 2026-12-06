import { BETTER_AUTH_SECRET } from 'astro:env/server';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { anonymous, bearer, magicLink } from 'better-auth/plugins';
import { appOrigins } from './app-origins';
import { endPlanOf } from './billing';
import { getDb } from './db';
import * as schema from './db/schema';
import { LINK_LIFETIME_SECONDS, sendExistingAccountEmail, sendJoinAccountEmail, sendPasswordResetEmail, sendSignInLinkEmail, sendVerificationEmail } from './email';
import { addressOf, GUEST_EMAIL_DOMAIN, guestDoor, isPerson, noteGuestBegan } from './guests';
import { noteGuestLoggedIn } from './merge';
import { isRecord, withPublicIds } from './public-ids';
import { RATE_LIMIT_ON, SITE_RATE_RULES } from './rate-limit';
import { afterResponse, siteUrl } from './site';

const DAY_SECONDS = 60 * 60 * 24;

/**
 * Made here, never taken from a request. Better Auth answers a sign-up for an
 * address that already has an account with a made-up user, and the default
 * gives that one a uuid too, so the two answers cannot be told apart.
 */
const publicId = {
  uuid: { type: 'string', required: false, input: false, defaultValue: () => crypto.randomUUID() },
} as const;

/**
 * Vercel's per-deploy hosts, so signing in works on a preview without
 * configuration. Production is covered by the base URL.
 */
function previewOrigins(): string[] {
  return [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].flatMap((host) => (host ? [`https://${host}`] : []));
}

/** Row ids stay on the server: whatever an endpoint answers, a record's `id` is its uuid. */
const afterAuth = createAuthMiddleware(async (ctx) => {
  // A guest who has just begun is counted.
  if (ctx.path === '/sign-in/anonymous') {
    const began = ctx.context.newSession?.user as { uuid?: string } | undefined;
    if (began?.uuid) await noteGuestBegan(began.uuid).catch((error: unknown) => console.error('A guest who began was not counted.', error));
  }
  const answer = ctx.context.returned;
  if (answer instanceof Response || answer instanceof Error) return;
  const shaped = withPublicIds(answer);
  if (shaped !== answer && (isRecord(shaped) || Array.isArray(shaped))) return ctx.json(shaped);
});

/**
 * Somebody signed up with an address that already has an account. They are
 * told to check their inbox, as for a new address, so the page gives nothing
 * away. The inbox's owner is told the rest: a confirmed account gets the way
 * to a new password, and one never confirmed gets its confirmation link
 * again. It goes after the answer, so the answer takes no longer for it.
 */
function tellExistingAccount(account: { email: string; emailVerified: boolean }, request: Request | undefined): void {
  const origin = siteUrl() ?? (request && new URL(request.url).origin);
  if (!origin) {
    console.error('A sign-up for an existing account had no address to build its email from. Nothing was sent.');
    return;
  }
  const told = account.emailVerified
    ? sendExistingAccountEmail(account.email, `${origin}/login/?forgot=1`)
    : getAuth().then((auth) =>
        auth.api.sendVerificationEmail({ body: { email: account.email, callbackURL: `${origin}/?verified=1` } }),
      );
  afterResponse(told, 'The email for a sign-up with an existing address');
}

/** The header a browser sends the token Turnstile gave it in, when it asks to begin as a guest. */
export const PERSON_HEADER = 'x-turnstile-token';

/**
 * Beginning as a guest is the one way to an account with nothing proved, so
 * it is the one checked here before Better Auth does anything: guests have
 * to be let in at all, whoever asks has to be a person and not a script, and
 * their address must not have begun too many guests today. The checks are on
 * Better Auth's own endpoint, so there is no way round them.
 */
const guardGuests = createAuthMiddleware(async (ctx) => {
  if (ctx.path !== '/sign-in/anonymous') return;
  const headers = ctx.headers ?? new Headers();
  const refuse = (message: string) => new APIError('FORBIDDEN', { code: 'GUESTS_CLOSED', message });
  if (!(await isPerson(headers.get(PERSON_HEADER)))) throw refuse('We could not tell that you are a person. Make a free account to carry on.');
  const door = await guestDoor(addressOf(headers));
  // Its own code, so the page can say why: guests are let in, and this address has had its share for today.
  if (door === 'full') throw new APIError('FORBIDDEN', { code: 'GUESTS_BUSY', message: 'A lot of people have started from your network today. Make a free account to carry on.' });
  if (door === 'closed') throw refuse('Learning without an account is not open just now. Make a free account to carry on.');
});

/**
 * Links that are caught and not sent. Making a guest an account ends by
 * logging them in wherever the link was opened, and the way to a session that
 * goes through Better Auth's own doors is one of its log-in links, asked for
 * and opened here on the server. Each is known by a name made for the asking.
 */
const caught = new Map<string, (url: string) => void>();
/** Names given out here for a link that is to say "you already have an account". Only a name from this set gets that email, so nobody outside can have it sent. */
export const joins = new Set<string>();

/** Asks for a log-in link that will be handed back here and not emailed. */
export function catchLink(name: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const tooLong = setTimeout(() => {
      caught.delete(name);
      reject(new Error('The log-in link was never made.'));
    }, 10_000);
    caught.set(name, (url) => {
      clearTimeout(tooLong);
      caught.delete(name);
      resolve(url);
    });
  });
}

async function build() {
  const secret = BETTER_AUTH_SECRET;
  if (!secret) {
    throw new Error('BETTER_AUTH_SECRET is not set. Make one with `openssl rand -base64 32`, a different one per environment.');
  }

  return betterAuth({
    appName: 'Poop Lessons',
    secret,
    // Where the links in an email point.
    baseURL: siteUrl(),
    trustedOrigins: [...previewOrigins(), ...appOrigins()],
    database: drizzleAdapter(await getDb(), { provider: 'pg', schema }),

    // Deleting needs the password again or, for an account that has none, a
    // log-in within the last day. The database takes the account's sessions,
    // courses and everything learned with it. A plan is ended first, so
    // nobody pays for an account that is gone: if it cannot be ended, the
    // account is not deleted.
    user: {
      additionalFields: publicId,
      deleteUser: {
        enabled: true,
        beforeDelete: async (leaving) => {
          await endPlanOf(Number(leaving.id)).catch((error: unknown) => {
            console.error(`Account ${leaving.id} asked to be deleted and its Pro plan could not be cancelled, so it was not deleted.`, error);
            throw new APIError('BAD_REQUEST', { code: 'PLAN_NOT_CANCELLED', message: 'We could not cancel your Pro plan, so nothing was deleted. Cancel it from Settings first, then try again.' });
          });
        },
      },
    },

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      requireEmailVerification: true,
      resetPasswordTokenExpiresIn: LINK_LIFETIME_SECONDS,
      sendResetPassword: async ({ user, url }) => {
        await sendPasswordResetEmail(user.email, url);
      },
      onExistingUserSignUp: async ({ user }, request) => tellExistingAccount(user, request),
    },

    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      expiresIn: LINK_LIFETIME_SECONDS,
      sendVerificationEmail: async ({ user, url }) => {
        await sendVerificationEmail(user.email, url);
      },
    },

    session: {
      expiresIn: 30 * DAY_SECONDS,
      updateAge: DAY_SECONDS,
      additionalFields: publicId,
    },

    // On in production, as Better Auth has it. It counts in the database:
    // counted in memory, each server on Vercel would keep a count of its own.
    // Asking who is logged in is not counted. Every page asks that as it
    // loads, and counting it would write to the database for each visitor.
    // The site's own counted routes are named so their rows are kept long
    // enough.
    rateLimit: {
      enabled: RATE_LIMIT_ON,
      storage: 'database',
      customRules: { '/get-session': false, ...SITE_RATE_RULES },
    },

    advanced: { database: { generateId: 'serial' } },
    hooks: { before: guardGuests, after: afterAuth },
    plugins: [
      // The phone apps cannot hold the site's cookie, so a log-in is also
      // answered with a token they send back in a header.
      bearer(),
      // A guest: an account with nothing proved, for learning before making
      // one. Its address is made up and reaches nobody. Better Auth is told
      // never to delete a guest by itself: what becomes of one, and of what
      // they did, is decided here (see guests.ts).
      anonymous({
        emailDomainName: GUEST_EMAIL_DOMAIN,
        generateName: () => 'Guest',
        disableDeleteAnonymousUser: true,
        // A guest's browser has just logged in to an account. Nothing is moved by that: the owner is asked, on the
        // next page, whether to bring what the guest learned, and apart from that what the guest bought.
        onLinkAccount: async ({ anonymousUser, newUser }) => {
          const [from, to] = [Number(anonymousUser.user.id), Number(newUser.user.id)];
          if (!Number.isInteger(from) || !Number.isInteger(to) || from === to) return;
          await noteGuestLoggedIn(from, to).catch((error: unknown) => console.error(`Guest ${from} logged in to account ${to} and it could NOT be noted, so they will not be asked about what the guest did.`, error));
        },
      }),
      // Logging in by a link sent to the address, with no password. An
      // address with no account gets one by opening the link, which proves
      // the address as it does so.
      magicLink({
        expiresIn: LINK_LIFETIME_SECONDS,
        storeToken: 'hashed',
        sendMagicLink: async ({ email, url, metadata }) => {
          const name = (metadata as { catch?: unknown } | undefined)?.catch;
          const handBack = typeof name === 'string' ? caught.get(name) : undefined;
          if (handBack) return handBack(url);
          // To an address that has an account, from a guest who asked to keep their progress under it.
          const join = (metadata as { join?: unknown } | undefined)?.join;
          if (typeof join === 'string' && joins.delete(join)) return sendJoinAccountEmail(email, url);
          await sendSignInLinkEmail(email, url);
        },
      }),
    ],
  });
}

let auth: ReturnType<typeof build> | null = null;

/** Better Auth, built on first use for the reason `getDb` is. */
export function getAuth(): ReturnType<typeof build> {
  auth ??= build().catch((error: unknown) => {
    auth = null;
    throw error;
  });
  return auth;
}
