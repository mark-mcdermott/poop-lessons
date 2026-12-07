import { forAccount, idParam } from '../../../../server/api';
import { writeNextAhead } from '../../../../server/courses';

export const prerender = false;

/** Said by the page once a lesson is being read: the one after it can be written now, to be there when it is asked for. */
export const POST = forAccount(async (account, context) => writeNextAhead(account, idParam(context)));
