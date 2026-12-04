import type { APIRoute } from 'astro';
import { SUPPORT_EMAIL, TURNSTILE_SITE_KEY } from 'astro:env/server';
import { and, eq, notExists, sql } from 'drizzle-orm';
import { forAccount } from '../../../server/api';
import { getDb } from '../../../server/db';
import { subscription, user } from '../../../server/db/schema';
import { guestLimits } from '../../../server/guests';
import { json, Refused } from '../../../server/site';

export const prerender = false;

/**
 * Whether somebody may learn here with no account, whether they may buy Pro
 * with none, the key their browser needs to show it is a person's, and where
 * to write for help. Anybody may ask: it is what the page needs
 * to know before offering to begin.
 */
export const GET: APIRoute = async () => {
  const { open, proOpen } = await guestLimits();
  return json({ open, proOpen, siteKey: open || proOpen ? (TURNSTILE_SITE_KEY ?? null) : null, support: SUPPORT_EMAIL ?? null });
};

/**
 * A guest asks to be forgotten: they, and everything they did, are deleted.
 * It is for a guest only, who has no password to confirm with and nothing
 * but this browser to lose. One who has bought Pro is not deleted this way:
 * there is a subscription to cancel first, and an address to do it from.
 */
export const DELETE = forAccount(async (account) => {
  if (!account.guest) throw new Refused('not_a_guest', 'An account is deleted from its settings, with its password.', 409);
  const db = await getDb();
  const gone = await db
    .delete(user)
    .where(and(eq(user.id, account.id), eq(user.isAnonymous, true), notExists(db.select({ one: sql`1` }).from(subscription).where(eq(subscription.userId, user.id)))))
    .returning({ id: user.id });
  if (gone.length === 0) throw new Refused('has_purchase', 'There is a purchase with this. Keep your progress under an email address first, then cancel or delete from there.', 409);
  return { deleted: true };
});
