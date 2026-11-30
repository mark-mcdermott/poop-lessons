import { forAccount } from '../../server/api';
import { getMe } from '../../server/learning';

export const prerender = false;

/** The account that is asking, with its plan, level, streak and how many reviews are due. */
export const GET = forAccount((account) => getMe(account));
