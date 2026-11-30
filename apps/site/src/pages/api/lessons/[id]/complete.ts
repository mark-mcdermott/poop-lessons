import { forAccount, idParam } from '../../../../server/api';
import { completeLesson } from '../../../../server/learning';

export const prerender = false;

/** Finishes a lesson: its score, what it earned, and the lesson that comes next. */
export const POST = forAccount((account, context) => completeLesson(account, idParam(context)));
