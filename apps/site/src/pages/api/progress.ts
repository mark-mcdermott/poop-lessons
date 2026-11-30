import { forAccount } from '../../server/api';
import { getProgress } from '../../server/learning';

export const prerender = false;

/** What the progress page shows: totals, badges and the last two weeks. */
export const GET = forAccount((account) => getProgress(account));
