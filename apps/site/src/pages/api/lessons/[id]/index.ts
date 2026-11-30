import { forAccount, idParam } from '../../../../server/api';
import { getLessonView } from '../../../../server/courses';

export const prerender = false;

/**
 * A lesson to read. One not yet written is written by this request, unless
 * another is already writing it: then it comes back as `writing`, and the
 * page asks again in a moment. `?retry=1` takes up one whose writing failed.
 */
export const GET = forAccount(async (account, context) => ({
  lesson: await getLessonView(account, idParam(context), context.url.searchParams.has('retry')),
}));
