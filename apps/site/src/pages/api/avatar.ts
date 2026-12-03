import { forAccount } from '../../server/api';
import { Refused } from '../../server/site';
import { AVATAR_MAX_BYTES, keepAvatar, readAvatar, removeAvatar } from '../../server/avatars';

export const prerender = false;

/** The picture of the account that is asking. Nobody else's is ever sent. */
export const GET = forAccount(async (account) => {
  const picture = await readAvatar(account);
  if (!picture) throw new Refused('not_found', 'There is no picture here.', 404);
  return new Response(new Uint8Array(picture.bytes), {
    headers: {
      'content-type': picture.mime,
      // Its address changes when it does, so a browser may keep it; it is one person's, so nothing between may.
      'cache-control': 'private, max-age=31536000, immutable',
      // It is shown as the kind of picture it was found to be, and as nothing else.
      'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'",
    },
  });
});

/** Keeps the picture in the request's body as the account's own. */
export const POST = forAccount(async (account, { request }) => {
  // Said to be too big before any of it is read.
  if (Number(request.headers.get('content-length') ?? 0) > AVATAR_MAX_BYTES) throw new Refused('too_big', 'That picture is too big. Try a smaller one.', 413);
  return keepAvatar(account, new Uint8Array(await request.arrayBuffer()));
});

/** Takes the account's picture away. */
export const DELETE = forAccount((account) => removeAvatar(account));
