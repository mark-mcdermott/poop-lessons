# pooplessons

Learn anything, one sitting at a time. `README.md` says what is built and
what has been checked; `docs/borrowed.md` says what came from Fullstack
Wolfpack. The stack and its habits are boombapbot's.

## Commands

```bash
pnpm install
pnpm fake:llm      # a stand-in for the model, on :4010
pnpm dev           # http://localhost:4321
```

Checks, in the order CI runs them:

```bash
pnpm typecheck
pnpm test:unit     # Vitest; the site's tests run on PGlite in memory
pnpm build
```

- One Vitest file: `pnpm exec vitest run apps/site/test/learning-loop.test.ts`.
- After changing `apps/site/src/server/db/schema.ts`: `pnpm db:generate`,
  and commit the new file under `apps/site/drizzle/`. `pnpm db:migrate`
  applies them to the database in `DATABASE_URL`. PGlite applies them itself
  when it opens.

## How it fits together

- `packages/lessons/` knows no database, no network and no page. Anything
  that is arithmetic, a prompt, a schema or a rule about learning goes
  there, with a test. The site must never be imported from it.
- Every page is prerendered. Only routes under `/api` run on a server, and
  each says `export const prerender = false`.
- There is no auth middleware. A route for a logged-in account is made with
  `forAccount` (`server/api.ts`), which settles who is asking before the
  handler runs. A reason to say no is thrown as `Refused`, with a `code`
  for the page and a `message` for the person.
- Every table has an integer `id` that never leaves the server and a `uuid`
  that is its only name outside. An API answer never carries a row id.
- A course belongs to one account. Every read of a course, lesson, segment,
  question or card joins up to `courses.user_id` and answers 404 for anybody
  else's, never 403.
- A lesson view never carries an answer key. `correctIndex`,
  `expectedAnswer` and `explanation` go out only with an answer already
  given (`shownAttempt`).
- Only the first answer to a question counts. A guess in a `predict`
  segment is never scored, pays nothing and makes no review card.
- The model is reached only through `server/llm.ts`. A lesson is written
  only by `ensureWritten`, which takes the lesson with one `UPDATE` so two
  requests cannot both write it. A failed lesson is written again only when
  asked with `?retry=1`: a page that polls must not hammer a model that is
  down.
- The database driver is Neon over HTTP, which has no transactions. Writes
  are single statements, in an order that leaves nothing wrong if one fails.
- `packages/shop/` is the shop's catalog, cart and address schemas, and
  `apps/site/src/server/shop/` what the server does with them. Both came
  from boombapbot and should stay close to it, so a fix there can be
  brought here. Prices are only ever read from the catalog on the server,
  and shipping only ever from Printful: nothing about money is taken from
  a request.
- Settings come from `astro:env/server` and are read when a request needs
  them, never at build time. The database and Better Auth are made on first
  use for the same reason.
- Tests put a stand-in in the model's place with `useWriter`
  (`server/writer.ts`). Nothing in a test reaches the network.

## Writing

- Versions are pinned exactly (`.npmrc`).
- Comments say why, in plain sentences. Where code came from Wolfpack, the
  comment at the top of the file says which file.
- There are two editions. The website's motto is "Know your shit."; a build
  with `PUBLIC_EDITION=clean`, for the app stores, says "Know your stuff."
  Every word that differs is in `apps/site/src/brand.ts`, and nowhere else
  may the site swear: `pnpm check:clean` builds the clean edition and fails
  on a curse. The edition is fixed when the site is built. A page never
  decides it from a referrer or a user agent.
- The phone apps carry the site's own pages (`pnpm build:app`), served from
  inside the app and not by the site. Such a page finds its server through
  `client/server.ts` and logs in with a token in a header, never the cookie.
  Every call to the server goes through `client/api.ts` or `client/auth.ts`
  so that this holds; a bare `fetch('/api/...')` in a component would work
  on the website and fail in the app. `IN_APP` hides the shop and anything
  about buying Pro.
- `/about/` and `/policies/` carry no motto in either edition: they are the
  pages a store listing links to.
- Words on a page are the learner's words: lesson, course, review. Buttons
  say what they do. The bathroom jokes are few, and never in a lesson.
  What is said over a right or a wrong answer (`client/cheers.ts`) is the
  site's own voice and may be silly, with a bathroom pun here and there, but
  never unkind: it laughs at the miss, not at the person. A
  lesson may use a rude example where its subject really has one (the
  swear word with the sound being taught): that is the subject's humor,
  not the site's.
