# pooplessons

Learn anything, one sitting at a time. Name a topic and an AI model plans a
short course on it, then writes one lesson at a time: about three minutes
each, one idea each, with a guess to commit to and a few questions at the
end. Answers earn XP and keep a streak, and the questions come back later in
Review, spaced out so they stick.

This is **v0.1**, built in one go and not yet deployed anywhere. It has been
run end to end against a stand-in for the model (see
[What has and has not been checked](#what-has-and-has-not-been-checked)).

## The brand

Professor Poo, the mint tile, the paper roll and "Know your shit." are the
owner's. `apps/site/public/brand/professor-poo.png` was cut out of a brand
board as a stand-in until the artwork is exported on its own: replace the
file and nothing else changes.

## Run it

You need Node 22.23.4 (`.nvmrc`) and pnpm 10.28.0 (`corepack enable`
provides it).

```bash
pnpm install
```

```bash
cp apps/site/.env.example apps/site/.env
```

To try everything with no accounts anywhere, put the five lines from the top
of that file into `apps/site/.env`. They give you a database in a folder,
email written to files, and a stand-in for the model. Then, in two terminals:

```bash
pnpm fake:llm
```

```bash
pnpm dev
```

Open http://localhost:4321. When you make an account, the confirmation
link is in the newest file under `apps/site/.data/outbox/`.

The stand-in writes filler in the right shape. For real lessons, set
`ANTHROPIC_API_KEY` (or `OPENAI_API_KEY`) and take `ANTHROPIC_API_URL` out.

## Checks

```bash
pnpm typecheck
```

```bash
pnpm test
```

```bash
pnpm build
```

`pnpm serve` runs the production build's Node server.

## Deploy

Vercel builds every push itself: one project, Root Directory `apps/site`,
with the values from `apps/site/.env.example` set in the project. A push to
a branch gets a preview address; a push to `main` goes live. Vercel never
touches the database: the Migrate workflow applies `apps/site/drizzle/` to
it, from a repository secret called `DATABASE_URL`.

## How it fits together

- `packages/lessons/` is everything about learning that needs no database
  and no network: what the model is asked and what is accepted from it,
  marking, XP and streaks, spaced repetition, the pace of the next lesson,
  the tutor's prompt, badges, plans, and the shapes the page and the server
  exchange. It is where the tests are thickest.
- `apps/site/` is the site: Astro, with every page prerendered and only
  `/api` on a server. `src/server/` is the database (Drizzle on Neon, or
  PGlite in a folder), accounts (Better Auth), email (Resend), the model
  (`llm.ts`, `writer.ts`), courses and lesson writing (`courses.ts`), the
  lesson loop (`learning.ts`), review, the tutor and billing (Stripe).
  `src/components/` is the React app, mounted once per page.
- `scripts/fake-llm.mjs` is the stand-in for the model.

[`docs/conventions.md`](docs/conventions.md) has the rules the code keeps
to. [`docs/borrowed.md`](docs/borrowed.md) says what came from Fullstack
Wolfpack and what was changed on the way.

## What has and has not been checked

Checked: the typecheck, 40 unit tests (nine of them run the whole loop
against a real Postgres in memory), the production build, and a pass through
the built site in a browser at phone and desktop widths with the stand-in
model: sign-up, the emailed link, starting a course, a lesson, answers, the
score, the course page, review, progress and the account page.

Not checked, because it needs keys this was built without:

- **A real model.** The prompts have never been answered by Claude or
  OpenAI. The default model names in `apps/site/src/server/llm.ts` are a
  best guess and should be checked against the provider's current list.
  Expect to tune the prompts after reading the first few real lessons.
- **Stripe.** Checkout, the portal and the webhook are written and
  typechecked, and never called.
- **Neon and Vercel.** Only PGlite and the Node server have run.
- **Resend.** Only the outbox folder has been used.

Not built: phone and desktop apps, guest mode, browser tests, and any
admin page. `apps/site/src/pages/policies.astro` is a first draft and says
so.
