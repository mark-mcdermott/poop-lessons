import type { LessonView } from '@pooplessons/lessons';

/**
 * Where to open a lesson. A reader who has been in it before is put back on
 * the part they were on, wherever they were when they left it. Never past a
 * question still to be answered, though: nothing after one may be read first.
 * A lesson with no place kept opens at its first unanswered question once any
 * has been answered, and at its end when they all have.
 */
export function resumeAt(lesson: Pick<LessonView, 'segments' | 'place'>): number {
  const last = Math.max(0, lesson.segments.length - 1);
  const open = lesson.segments.findIndex((segment) => segment.questions.some((question) => !question.answered));
  const furthest = open === -1 ? last : open;
  if (lesson.place !== null) return Math.min(lesson.place, furthest);
  const begun = lesson.segments.some((segment) => segment.questions.some((question) => question.answered));
  return begun ? furthest : 0;
}
