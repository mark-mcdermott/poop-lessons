import { forAccount } from '../../../server/api';
import { importSampledCourse } from '../../../server/samples';

export const prerender = false;

/** Puts one course written by `pnpm sample:course` into the account of whoever runs the site. One course to a request, so a big file is many small saves and not one long one. */
export const POST = forAccount(async (account, context) => importSampledCourse(account, await context.request.json().catch(() => null)));
