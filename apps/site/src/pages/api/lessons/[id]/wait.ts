import { forAccount, idParam } from '../../../../server/api';
import { waitFor } from '../../../../server/courses';

export const prerender = false;

/** What to show while a lesson is being written: what it is, the course's plan, and how far along the wait probably is. It starts nothing. */
export const GET = forAccount(async (account, context) => ({ wait: await waitFor(account, idParam(context)) }));
