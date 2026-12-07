import { forAccount, idParam } from '../../../../server/api';
import { tellAgain } from '../../../../server/courses';

export const prerender = false;

/** Has a finished lesson written a second time, another way. It answers when the new telling is there. */
export const POST = forAccount((account, context) => tellAgain(account, idParam(context)));
