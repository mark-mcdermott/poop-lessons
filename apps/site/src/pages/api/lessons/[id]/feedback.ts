import { lessonFeedbackRequestSchema } from '@pooplessons/lessons';
import { forAccount, idParam, readBody } from '../../../../server/api';
import { saveFeedback } from '../../../../server/feedback';

export const prerender = false;

/** Keeps what a learner thought of a lesson: a thumb, a word on it, and from whoever runs the site a mark out of ten. */
export const POST = forAccount(async (account, context) => ({
  feedback: await saveFeedback(account, idParam(context), await readBody(context.request, lessonFeedbackRequestSchema)),
}));
