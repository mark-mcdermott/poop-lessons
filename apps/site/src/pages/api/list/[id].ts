import { forAccount, idParam } from '../../../server/api';
import { dropFromList } from '../../../server/list';

export const prerender = false;

/** Takes one thing off the list. */
export const DELETE = forAccount((account, context) => dropFromList(account, idParam(context)));
