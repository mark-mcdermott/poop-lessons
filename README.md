# pooplessons

Learn anything, one sitting at a time. Name a topic and an AI model plans a
short course on it, then writes one lesson at a time: about three minutes
each, one idea each, with a guess to commit to and a few questions at the
end. Answers earn XP and keep a streak, and the questions come back later in
Review, spaced out so they stick.

This is **v0.1**, live at [pooplessons.com](https://pooplessons.com) on
Vercel, Neon and Resend, with Claude writing the lessons (see
[What has and has not been checked](#what-has-and-has-not-been-checked)).

## The brand

Professor Poo, the mint tile, the paper roll and "Know your shit." are the
owner's. `apps/site/public/brand/professor-poo.svg` is his artwork, as he
drew it. To change the picture, replace that file, and make
`professor-poo-email.png` from it again for the emails, which cannot show an
SVG.

There are two editions. The website says "Know your shit." A build with
`PUBLIC_EDITION=clean` is the one for the app stores and says "Know your
stuff." `apps/site/src/brand.ts` holds every word that differs.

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

## The shop

Merchandise, printed and sent by Printful and paid for through Stripe, as
boombapbot's is: the code came from there. It stays shut until it has
something to sell and both services have keys.

- `pnpm scenes:add <batch.zip | folder | manifest.json> ...` takes in
  pictures of the Professor at something, as they come from the art desk:
  each is cut to its drawing and made small (`apps/site/public/professor/scene`),
  and what is known of it goes into `packages/lessons/data/scenes.json`,
  which lessons are matched against. Only a scene marked `Approved` is ever
  shown. A manifest given alone, with no pictures, changes what is known of
  scenes already here: that is how one is approved after review. Commit what
  it writes.
  What a scene suits beyond its own tags (the subject it belongs to, such as
  `swimming` for a breaststroke kick) is kept apart, in
  `packages/lessons/data/scene-subjects.json`, by hand: a single-word tag
  that came with a picture never chooses it alone, so a new batch is gone
  through and given subjects there. Where a manifest has `subjects` for a
  new scene, the command takes those of several words as a start and lists
  those of one word to be judged by hand. It says which scenes have none.
- `pnpm shop:sync` reads the products of the Printful store into
  `packages/shop/data/shop.json`, with a picture of each under
  `apps/site/public/shop/`. Commit what it writes. The page shows prices
  from that file and the server charges from it.
- `pnpm shop:webhook --register` gives Printful the address to send
  shipping updates to. It needs `PRINTFUL_WEBHOOK_SECRET` set on the live
  site first.
- A paid order sends its buyer a confirmation from the site itself
  (`sendOrderEmail`), once, whether or not Stripe is set to send a receipt.
- Stripe's webhook is the one Pro uses, `/api/webhooks/stripe`. A checkout
  that names an order is the shop's and is sent to Printful; any other is
  for Pro.
- Both commands can be run from GitHub with no key on a laptop: the Shop
  workflow, from the Actions tab, with `PRINTFUL_API_KEY` and
  `PRINTFUL_WEBHOOK_SECRET` as repository secrets.
- To try it with nobody's account: `pnpm fake:shop`, with the lines from the
  top of `scripts/fake-shop.mjs` in `apps/site/.env`.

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

Text size and dark mode are behind the "Aa" button at the top of every page
(`components/LookButton.tsx`, `client/look.ts`). The choice is kept in the
browser, not on the account. Dark mode is the last block of
`styles/global.css`: it changes the named colours and nothing else, so a new
colour should be given a name in `@theme` and not written where it is used.
It has been looked at in a browser with the stand-in model, and not yet on a
real phone.

## What has and has not been checked

Checked: the typecheck, 65 unit tests (nine of them run the whole loop
against a real Postgres in memory), the production build, and a pass through
the built site in a browser at phone and desktop widths with the stand-in
model: sign-up, the emailed link, starting a course, a lesson, answers, the
score, the course page, review, progress and the account page.

Not checked yet:

- **Most models.** The live site has written lessons with Claude Haiku
  (`LESSON_MODEL`). The Sonnet default and OpenAI have never been tried.
- **Stripe.** Pro's checkout and portal are written and typechecked, and
  never called. The shop's checkout and its webhook have run against a
  stand-in for Stripe, never the real one.
- **Printful.** The shop has taken an order end to end against a stand-in:
  quotes, a draft order, the go-ahead and a shipping update. `shop:sync`
  and `shop:webhook` have never talked to the real Printful from here.

Begun and not finished: the phone apps. `apps/mobile/` is a Capacitor shell
around the site's own pages, and logging in from it works in a browser
standing in for a phone. It has never run on one. Its README says what is
left.

Not built: a desktop app and browser tests. Learning and buying Pro with no account are built and are off until
switched on on the Admin page: see [`docs/guest-release.md`](docs/guest-release.md). `apps/site/src/pages/policies.astro`
has been checked against what the site does, and has not been read by a lawyer.
