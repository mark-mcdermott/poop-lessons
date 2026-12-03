import { lessonPlaceRequestSchema } from '@pooplessons/lessons';
import { forAccount, idParam, readBody } from '../../../../server/api';
import { keepPlace } from '../../../../server/courses';

export const prerender = false;

/** Keeps the part of a lesson its reader has got to. */
export const POST = forAccount(async (account, context) => {
  const { at } = await readBody(context.request, lessonPlaceRequestSchema);
  return keepPlace(account, idParam(context), at);
});
