// Whether somebody likes their lessons to end in questions. Most do, and it is what a course has unless told
// otherwise. One who has said no on a course is not asked again on the next: the choice is kept in the browser,
// beside their text size, and sent with each course they start.

const KEY = 'pooplessons.quiz';

/** False only for somebody who has chosen lessons without questions on this browser. */
export function wantsQuiz(): boolean {
  try {
    return window.localStorage.getItem(KEY) !== 'no';
  } catch {
    return true;
  }
}

/** Keeps the choice for the next course started here. */
export function keepQuiz(quiz: boolean): void {
  try {
    window.localStorage.setItem(KEY, quiz ? 'yes' : 'no');
  } catch {
    // A browser that will not keep it still has the course it was chosen on.
  }
}
