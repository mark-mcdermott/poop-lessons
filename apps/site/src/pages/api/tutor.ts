import { tutorRequestSchema } from '@pooplessons/lessons';
import { forAccount, readBody } from '../../server/api';
import { runTutor } from '../../server/tutor';

export const prerender = false;

/** The tutor's reply about the part of a lesson that is on the screen, and how many questions are left today for an account that is not on Pro. */
export const POST = forAccount(async (account, { request }) => runTutor(account, await readBody(request, tutorRequestSchema)));
