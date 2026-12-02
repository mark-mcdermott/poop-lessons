import { forAccount } from '../../server/api';
import { feedbackReport } from '../../server/feedback';

export const prerender = false;

/** Everything said about the lessons. Only whoever runs the site can read it. */
export const GET = forAccount((account) => feedbackReport(account));
