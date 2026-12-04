import { createCourseRequestSchema } from '@pooplessons/lessons';
import { forAccount, readBody } from '../../../server/api';
import { tierOf } from '../../../server/billing';
import { createCourse, listCourses } from '../../../server/courses';
import { addressOf } from '../../../server/guests';

export const prerender = false;

/** The courses of the account that is asking, the most lately touched first. */
export const GET = forAccount(async (account) => ({ courses: await listCourses(account) }));

/** Plans a course on a topic. Its first lesson is written after the answer has gone. */
export const POST = forAccount(async (account, { request }) => {
  const asked = await readBody(request, createCourseRequestSchema);
  return { course: await createCourse(account, asked, await tierOf(account.id), addressOf(request.headers)) };
}, 201);
