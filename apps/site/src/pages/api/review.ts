import { reviewRequestSchema } from '@pooplessons/lessons';
import { forAccount, readBody } from '../../server/api';
import { getReviewQueue, gradeReview } from '../../server/review';

export const prerender = false;

/** The questions due to come back now. */
export const GET = forAccount((account) => getReviewQueue(account));

/** Marks a review answer and says when the question comes back next. */
export const POST = forAccount(async (account, { request }) => gradeReview(account, await readBody(request, reviewRequestSchema)));
