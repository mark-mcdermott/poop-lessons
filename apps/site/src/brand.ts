// The two editions of Poop Lessons.
//
// The website swears a little: its motto is "Know your shit." The phone apps
// may not, because the app stores want a listing, and everything a reviewer
// can reach from it, fit for any audience. So the apps are built as the
// clean edition, where the same motto is "Know your stuff."
//
// Which edition is decided when the site is built, by PUBLIC_EDITION, and
// never by who is looking. A page never guesses its reader from a referrer
// or a user agent: showing a reviewer one thing and everybody else another
// is the kind of trick the stores punish, and it would not work anyway.
//
// Every word that differs between the editions is here, so one search finds
// them all. Nothing else in the site may swear: `pnpm check:clean` builds
// the clean edition and fails if it finds a curse in it.

/** True in a build for the app stores. */
export const CLEAN: boolean = import.meta.env.PUBLIC_EDITION === 'clean';

/** The motto, as this edition says it. */
export const MOTTO = CLEAN ? 'Know your stuff.' : 'Know your shit.';

/** Said when a lesson is finished. */
export const LESSON_DONE = CLEAN ? 'Done. Now you know your stuff.' : 'Done. Now you know your shit.';
