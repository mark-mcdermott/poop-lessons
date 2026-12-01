import { appealRequestSchema } from '@pooplessons/lessons';
import { appealAnswer } from '../../server/appeals';
import { forAccount, readBody } from '../../server/api';

export const prerender = false;

/** Takes a second look at a written answer that was marked wrong. There is one to an answer. */
export const POST = forAccount(async (account, { request }) => appealAnswer(account, await readBody(request, appealRequestSchema)));
