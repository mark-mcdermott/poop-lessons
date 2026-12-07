import { keepForLaterRequestSchema } from '@pooplessons/lessons';
import { forAccount, readBody } from '../../../server/api';
import { keepForLater, listFor } from '../../../server/list';

export const prerender = false;

/** What the account that is asking has put by for later: topics to start, and lessons to come back to. */
export const GET = forAccount(async (account) => ({ list: await listFor(account) }));

/** Puts a topic or a finished lesson on the list. */
export const POST = forAccount(async (account, { request }) => keepForLater(account, await readBody(request, keepForLaterRequestSchema)), 201);
