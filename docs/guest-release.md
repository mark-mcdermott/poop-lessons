# Guests and Pro without an account: release checks

What has to be seen working, by hand, against the real Stripe and Cloudflare
before either switch is turned on in production. Everything here is done on a
laptop in a Stripe sandbox. Nothing touches the live site or live money.

Both switches are off until somebody turns them on on the Admin page, and are apart:
**Let people learn without an account** and **Let people buy Pro without an
account**. Turning either off stops new guests doing that and changes nothing
for anybody who has paid.

## Who owns what

- **Learning** (courses, answers, reviews, XP) belongs to whoever holds the
  browser it was done in. Logging in to an account from that browser moves
  nothing: the owner is asked, and it comes over only on a yes.
- **Purchases** (Pro, shop orders) belong to whoever holds the browser they
  were bought in. An email address matching is never proof: an address can
  be mistyped at a checkout. A paying guest's link only works in the buying
  browser. An account gets a guest's purchase only by logging in from the
  buying browser and asking for it by name in Account.
- **A buyer who lost that browser** writes in. Whoever runs the site checks
  the purchase in Stripe (the invoice number on the receipt and the card's
  last four, at least) and moves it from the Admin page, "Move a guest's purchase
  to an account". Set `SUPPORT_EMAIL` so buyers know where to write.
- **A paying guest can always cancel** from Account in the buying browser,
  with no account made.

## Setting up the sandbox

1. In the Stripe Dashboard, open the account picker and make a **sandbox**.
   Inside it: make a product with a recurring monthly price and copy the
   `price_…` id; copy the secret key (`sk_test_…`); and switch on the
   **customer portal** with cancelling allowed.
2. Install the Stripe CLI, `stripe login` (pick the sandbox), then leave this
   running: `stripe listen --forward-to localhost:4321/api/webhooks/stripe`.
   It prints a `whsec_…` signing secret.
3. In `apps/site/.env` (see `.env.example`), with a local database:

   ```
   STRIPE_SECRET_KEY=sk_test_…
   STRIPE_PRICE_ID=price_…
   STRIPE_WEBHOOK_SECRET=whsec_…        # from stripe listen
   TURNSTILE_SITE_KEY=1x00000000000000000000AA
   TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA
   ADMIN_EMAILS=you@example.com
   SUPPORT_EMAIL=you@example.com
   ```

   Those Turnstile keys are Cloudflare's own for testing and always pass.
4. `pnpm dev`. Log in as the admin address, open Admin from the menu, and switch both on.
5. `STRIPE_TEST_KEY=sk_test_… pnpm test:live` runs the two checks that talk
   to the real services: the duplicate-plan cancel and refund, run four times
   over, and Turnstile's pass, fail and already-used answers.

Test cards: `4242 4242 4242 4242` pays. `4000 0000 0000 0002` is declined.
`4000 0000 0000 0341` can be saved but fails when charged, for a failed
renewal. Any future date, any CVC.

## The checks

`auto` is covered by `pnpm test` against a real Postgres and the real Better
Auth, with stand-ins for Stripe and the model. `live` is covered by
`pnpm test:live`. `hand` needs a person, in the sandbox.

### Guest learning

| | Check | How |
|---|---|---|
| 1 | A guest completes a whole course: lessons, quizzes, review, XP | hand. Start from the homepage logged out, finish every lesson, answer a review. |
| 2 | Limits cannot be got round by requests at the same moment | auto (`guest-identity`: five courses at once, one is kept) |
| 3 | The sitewide spending cap holds | auto (ten guests at once against room for three). By hand: set the daily budget to 2 cents on the Admin page and watch the third course be refused. |
| 4 | Invalid, expired and reused Turnstile tokens are refused | live. By hand: swap the secret for `2x0000000000000000000000000000000AA` and see beginning as a guest refused, with the account form offered. Before production, repeat once with the real widget on the real hostname. |

### Authentication

| | Check | How |
|---|---|---|
| 5 | A guest registers without losing progress | auto, and hand: Keep my progress, open the link, same courses and XP. |
| 6 | Logging in to an existing account asks before bringing anything | auto, and hand: learn as a guest, log in to an account you already have, see the card, try both answers. |
| 7 | Expired and reused links are refused | auto for reuse and tampering. Hand for expiry: wait an hour, or use a link from an old email. |
| 8 | A shared browser never passes on a purchase silently | auto. Hand: buy Pro as a guest, log in to a different account in that browser. That account stays free until "Move Pro to my account" is pressed in Account. |

### Payments

| | Check | How |
|---|---|---|
| 9 | A sandbox purchase works | hand. Logged out, `/login/?pro=1`, pay with 4242. Account shows Pro within a few seconds and the email arrives. |
| 10 | Declined payment and abandoned checkout | hand. Pay with 0002: still free. Start a checkout and close the tab: still free, and the guest is not cleared out. |
| 11 | Repeated and out-of-order webhooks | auto. Hand: `stripe events resend evt_…` for the checkout event, twice. Nothing changes and no second email. |
| 12 | Renewal, and a failed renewal | hand. In the sandbox dashboard, on the subscription, reset the billing cycle to now: still Pro. Then make 0341 the customer's default card and reset again: Stripe shows past due, the site keeps Pro while it retries, and drops to free when Stripe gives up or you cancel. |
| 13 | Cancelling, and a refund | hand. As a paying guest, Account, Change or cancel my plan, cancel in Stripe's portal. Pro ends at the period end. Refund the invoice in the dashboard and confirm nothing breaks. |
| 14 | A second plan is resolved | live for the Stripe calls, auto for the rules. Hand: have Pro on an account, buy Pro as a guest in another browser profile, log in to the account there, press "Cancel and refund the second plan". One plan left, one full refund in Stripe. |
| 15 | Browser data cleared after buying | hand. Buy as a guest, clear cookies. Ask for a log-in link with the checkout address: the email says the link only works in the buying browser and where to write. Then do the support move from Account as the admin. |
| 16 | A mistyped email | auto. Hand: buy as a guest giving an address you can read in a *different* browser. Open the link there: refused. Back in the buying browser, Account, "Wrong address? Use another", and secure it under the right one. |

### Operational safety

| | Check | How |
|---|---|---|
| 17 | Clearing out idle guests leaves anybody who paid | auto |
| 18 | Switching guests off leaves paying guests as they were | auto, and hand: with a paying guest signed in, switch both off. They still have Pro, can open the portal, and can secure the account. |
| 19 | A failed cancellation never strands a plan | auto (Stripe failing at the cancel, then at the refund, then recovering). The plan stays on record until it is really cancelled. |
| 20 | The privacy policy says what the site does | hand. Read `/policies/` against the list above. It still wants a lawyer before live payments. |

## Before production

- A real Turnstile widget for `pooplessons.com`, with `TURNSTILE_SITE_KEY` and
  `TURNSTILE_SECRET_KEY` in Vercel. The live site refuses every guest while
  the secret is missing.
- `CRON_SECRET` and `SUPPORT_EMAIL` in Vercel.
- The live webhook sends `checkout.session.completed` and the three
  `customer.subscription.*` events, and the live customer portal is on.
- A spend limit on the model provider's account, behind the site's own budget.
- Switch on guest learning first. Watch cost and conversion on the Admin page for a
  while. Then switch on guest Pro.
