import { eq } from 'drizzle-orm';
import { Refused } from './site';
import { getDb } from './db';
import { avatar } from './db/schema';
import { consumeRateLimit } from './rate-limit';
import type { SignedInUser } from './session';

// A learner's own picture.
//
// The page that sends one has already cut it square and made it small, so
// what arrives is a few kilobytes. Nothing here trusts that: a picture is
// taken only if it is small and really is one of three kinds of picture, told
// by its first bytes and not by what the request calls it. It is only ever
// shown to the account it belongs to.

/** The largest picture taken. One made by the page is a tenth of this. */
export const AVATAR_MAX_BYTES = 200 * 1024;

/** What kind of picture some bytes are, by how they begin, or null when they are none of the kinds taken. */
export function pictureKind(bytes: Uint8Array): 'image/png' | 'image/jpeg' | 'image/webp' | null {
  const starts = (...head: number[]) => head.every((byte, index) => bytes[index] === byte);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return 'image/png';
  if (starts(0xff, 0xd8, 0xff)) return 'image/jpeg';
  // "RIFF", four bytes of length, then "WEBP".
  if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) return 'image/webp';
  return null;
}

/** Where an account's picture is to be had. The number changes when the picture does, so an old one is never shown from a cache. */
function addressOf(updatedAt: Date): string {
  return `/api/avatar?v=${updatedAt.getTime()}`;
}

/** The address of an account's picture, or null when it has none. */
export async function avatarOf(userId: number): Promise<string | null> {
  const db = await getDb();
  const [row] = await db.select({ updatedAt: avatar.updatedAt }).from(avatar).where(eq(avatar.userId, userId)).limit(1);
  return row ? addressOf(row.updatedAt) : null;
}

/** Keeps a picture as an account's own, in place of any it had. */
export async function keepAvatar(account: SignedInUser, bytes: Uint8Array): Promise<{ avatar: string }> {
  if (bytes.byteLength === 0) throw new Refused('no_picture', 'No picture came with that.', 400);
  if (bytes.byteLength > AVATAR_MAX_BYTES) throw new Refused('too_big', 'That picture is too big. Try a smaller one.', 413);
  const mime = pictureKind(bytes);
  if (!mime) throw new Refused('not_a_picture', 'That is not a picture this site can use. Try a JPEG, a PNG or a WebP.', 415);
  if (!(await consumeRateLimit(String(account.id), '/site/avatar/user'))) {
    throw new Refused('slow_down', 'That is a lot of pictures in one hour. Try again in a while.', 429);
  }
  const db = await getDb();
  const updatedAt = new Date();
  const data = Buffer.from(bytes).toString('base64');
  await db.insert(avatar).values({ userId: account.id, mime, data, updatedAt }).onConflictDoUpdate({ target: avatar.userId, set: { mime, data, updatedAt } });
  return { avatar: addressOf(updatedAt) };
}

/** An account's picture, as it is sent to a browser, or null when it has none. */
export async function readAvatar(account: SignedInUser): Promise<{ mime: string; bytes: Buffer } | null> {
  const db = await getDb();
  const [row] = await db.select({ mime: avatar.mime, data: avatar.data }).from(avatar).where(eq(avatar.userId, account.id)).limit(1);
  return row ? { mime: row.mime, bytes: Buffer.from(row.data, 'base64') } : null;
}

/** Takes an account's picture away. It is shown as its initial again. */
export async function removeAvatar(account: SignedInUser): Promise<{ avatar: null }> {
  const db = await getDb();
  await db.delete(avatar).where(eq(avatar.userId, account.id));
  return { avatar: null };
}
