import { describe, expect, it } from 'vitest';
import { isPerson } from '../../src/server/guests';

// Against Cloudflare itself: `pnpm test:live`. Cloudflare publishes secret
// keys for testing that always answer one way, whatever token they are given.
// This shows that the server asks Cloudflare, reads its answer rightly, and
// says no when Cloudflare says no. Skipped unless LIVE is set.
// https://developers.cloudflare.com/turnstile/troubleshooting/testing/

const ALWAYS_PASSES = '1x0000000000000000000000000000000AA';
const ALWAYS_FAILS = '2x0000000000000000000000000000000AA';
const ALREADY_SPENT = '3x0000000000000000000000000000000AA';
const token = 'XXXX.DUMMY.TOKEN.XXXX';

describe.skipIf(!process.env.LIVE)('Turnstile, for real', () => {
  it('lets through a token Cloudflare accepts', async () => expect(await isPerson(token, ALWAYS_PASSES, true)).toBe(true));
  it('refuses a token Cloudflare rejects', async () => expect(await isPerson(token, ALWAYS_FAILS, true)).toBe(false));
  it('refuses a token that was used before', async () => expect(await isPerson(token, ALREADY_SPENT, true)).toBe(false));
  it('refuses when there is no token at all', async () => expect(await isPerson('', ALWAYS_PASSES, true)).toBe(false));
});
