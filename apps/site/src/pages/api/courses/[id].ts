import { forAccount, idParam } from '../../../server/api';
import { deleteCourse, getCourse } from '../../../server/courses';

export const prerender = false;

/** One course with its lessons: which are done, which is next, which are still shut. */
export const GET = forAccount(async (account, context) => ({ course: await getCourse(account, idParam(context)) }));

/** Removes a course and everything learned in it. */
export const DELETE = forAccount(async (account, context) => {
  await deleteCourse(account, idParam(context));
  return { removed: true };
});
