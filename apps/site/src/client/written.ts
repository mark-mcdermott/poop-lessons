import type { Depth, Difficulty } from '@pooplessons/lessons';

/** Who a course is pitched at, as the end of "Written for…". */
const FOR: Record<Difficulty, string> = {
  beginner: 'someone new to it',
  intermediate: 'someone who knows a bit',
  advanced: 'someone who knows a lot',
};

/** And how it reads. */
const READS: Record<Depth, string> = {
  quick: 'quick and plain',
  fuller: 'like Wikipedia',
  deep: 'like a textbook',
};

/** How a course is written, in a line: "Written for someone new to it, quick and plain." */
export function writtenFor(difficulty: Difficulty, depth: Depth): string {
  return `Written for ${FOR[difficulty]}, ${READS[depth]}.`;
}
