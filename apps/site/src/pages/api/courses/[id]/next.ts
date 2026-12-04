import { forAccount, idParam } from '../../../../server/api';
import { followUpsFor } from '../../../../server/suggestions';

export const prerender = false;

/** A few topics that carry on from a course its learner has finished. None for a course still under way. */
export const GET = forAccount(async (account, context) => ({ topics: await followUpsFor(account, idParam(context)) }));
