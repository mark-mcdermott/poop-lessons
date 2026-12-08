import { detourRequestSchema } from '@pooplessons/lessons';
import { forAccount, idParam, readBody } from '../../../../server/api';
import { startDetour } from '../../../../server/courses';

export const prerender = false;

/** Begins one short lesson on a term that this lesson marks, and says which lesson it is. The page goes there, and comes back. */
export const POST = forAccount(async (account, context) => startDetour(account, idParam(context), await readBody(context.request, detourRequestSchema)));
