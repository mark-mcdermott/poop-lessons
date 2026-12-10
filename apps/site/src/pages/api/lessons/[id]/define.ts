import { forAccount, idParam } from '../../../../server/api';
import { defineInLesson } from '../../../../server/define';

export const prerender = false;

/** Says what a word or phrase of this lesson means, as the lesson uses it. The words must be in the lesson. */
export const POST = forAccount(async (account, context) => defineInLesson(account, idParam(context), await context.request.json().catch(() => null)));
