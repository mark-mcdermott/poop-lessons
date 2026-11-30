import { DIFFICULTIES, type Difficulty } from './generation';

// How hard the next lesson should be, from how the last answers went. No
// model is asked. From Fullstack Wolfpack's `core/adaptive.ts`.
//
// There it only made a recommendation, because a course was written all at
// once. Here a lesson is written just before it is read, so the recommendation
// goes into its prompt (`pacingNote`).

/**
 * The band to stay in. People learn fastest getting about 85% right. Above
 * the top of the band the next lesson steps up; under the bottom it steps down.
 */
export const RAISE_ABOVE = 85;
export const LOWER_BELOW = 70;

/** How many recent answers are looked at. */
export const PACING_WINDOW = 10;
/** With fewer answers than this, nobody is moved. */
export const PACING_MIN_ANSWERS = 4;

export type Direction = 'up' | 'down' | 'hold';

export function accuracyPct(correct: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((correct / total) * 100);
}

function step(current: Difficulty, direction: Direction): Difficulty {
  const index = DIFFICULTIES.indexOf(current);
  const moved = direction === 'up' ? index + 1 : direction === 'down' ? index - 1 : index;
  return DIFFICULTIES[Math.min(DIFFICULTIES.length - 1, Math.max(0, moved))] ?? current;
}

export interface Pacing {
  difficulty: Difficulty;
  direction: Direction;
  /** Said to the learner. */
  reason: string;
}

/** The difficulty for the next lesson, from the accuracy of the last `answers` scored answers. */
export function recommendDifficulty(recentAccuracy: number, current: Difficulty, answers: number): Pacing {
  if (answers < PACING_MIN_ANSWERS) {
    return { difficulty: current, direction: 'hold', reason: 'Not enough answers yet to change the pace.' };
  }
  if (recentAccuracy >= RAISE_ABOVE) {
    return {
      difficulty: step(current, 'up'),
      direction: 'up',
      reason: `You got ${recentAccuracy}% of the last questions right, so the next lesson goes a little deeper.`,
    };
  }
  if (recentAccuracy < LOWER_BELOW) {
    return {
      difficulty: step(current, 'down'),
      direction: 'down',
      reason: `You got ${recentAccuracy}% of the last questions right, so the next lesson slows down.`,
    };
  }
  return { difficulty: current, direction: 'hold', reason: `${recentAccuracy}% right is where learning goes fastest. Same pace.` };
}

/**
 * What the writer of the next lesson is told about the pace, or nothing when
 * it is holding. A lesson is never made harder by teaching more: only by
 * assuming more, or easier by taking a smaller step.
 */
export function pacingNote(pacing: Pacing, recentAccuracy: number): string | undefined {
  if (pacing.direction === 'up') {
    return `The reader answered ${recentAccuracy}% of recent questions correctly, which is too easy for them. Assume more, skip what is obvious, and make the check questions ask for a step of reasoning. Still one idea.`;
  }
  if (pacing.direction === 'down') {
    return `The reader answered only ${recentAccuracy}% of recent questions correctly. Take a smaller step this time: one concrete example followed all the way through, plainer words, and check questions that ask for exactly what was shown.`;
  }
  return undefined;
}
