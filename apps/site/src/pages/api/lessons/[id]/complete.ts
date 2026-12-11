import { forAccount, idParam } from '../../../../server/api';
import { completeLesson } from '../../../../server/learning';

export const prerender = false;

/** Finishes a lesson: its score, what it earned, and the lesson that comes next. Sent `skip`, it is finished with its questions left unanswered. */
export const POST = forAccount(async (account, context) => completeLesson(account, idParam(context), new Date(), await context.request.json().catch(() => null)));
