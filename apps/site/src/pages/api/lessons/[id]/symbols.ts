import { forAccount, idParam } from '../../../../server/api';
import { explainMath } from '../../../../server/define';

export const prerender = false;

/** Says what the symbols of one of this lesson's formulas stand for. The formula must be one the lesson sets apart. */
export const POST = forAccount(async (account, context) => explainMath(account, idParam(context), await context.request.json().catch(() => null)));
