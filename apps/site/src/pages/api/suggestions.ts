import { forAccount } from '../../server/api';
import { suggestionsFor } from '../../server/suggestions';

export const prerender = false;

/** Topics the account that is asking might like to study next, for beside the box a topic goes in. */
export const GET = forAccount(async (account) => ({ suggestions: await suggestionsFor(account) }));
