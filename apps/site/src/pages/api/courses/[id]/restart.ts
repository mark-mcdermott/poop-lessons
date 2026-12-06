import { restartCourseRequestSchema } from '@pooplessons/lessons';
import { forAccount, idParam, readBody } from '../../../../server/api';
import { tierOf } from '../../../../server/billing';
import { restartCourse } from '../../../../server/courses';
import { addressOf } from '../../../../server/guests';

export const prerender = false;

/**
 * Starts a course again, pitched and written another way, while nothing in
 * it is finished. The course it was is removed, and the new one is answered.
 */
export const POST = forAccount(async (account, context) => {
  const asked = await readBody(context.request, restartCourseRequestSchema);
  return { course: await restartCourse(account, idParam(context), asked, await tierOf(account.id), addressOf(context.request.headers)) };
}, 201);
