import { answerRequestSchema } from '@pooplessons/lessons';
import { forAccount, readBody } from '../../server/api';
import { submitAnswer } from '../../server/learning';

export const prerender = false;

/** Marks an answer to a question in a lesson, and says what the right one was. */
export const POST = forAccount(async (account, { request }) => submitAnswer(account, await readBody(request, answerRequestSchema)));
