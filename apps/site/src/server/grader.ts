import {
  buildAppealSystemPrompt,
  buildAppealUserPrompt,
  buildGradingSystemPrompt,
  buildGradingUserPrompt,
  extractJson,
  GRADE_JSON_SCHEMA,
  gradeResultSchema,
  heuristicGrade,
  isCorrectMcq,
  type AppealInput,
  type GradeInput,
  type GradeResult,
} from '@pooplessons/lessons';
import type { question } from './db/schema';
import { modelFor } from './llm';
import { Refused } from './site';

/**
 * Marks a written answer against its reference answer. With no model key, or
 * when the model fails, the answer is marked by how many of the reference
 * answer's words it has: marking always answers and never throws into the
 * lesson. From Fullstack Wolfpack's `server/grader.ts`.
 */
export async function gradeWritten(input: GradeInput): Promise<GradeResult> {
  const model = modelFor('grader');
  if (!model) return heuristicGrade(input);
  try {
    const raw = await model.complete({
      system: buildGradingSystemPrompt(),
      messages: [{ role: 'user', content: buildGradingUserPrompt(input) }],
      maxTokens: 400,
      jsonSchema: GRADE_JSON_SCHEMA,
    });
    return gradeResultSchema.parse(JSON.parse(extractJson(raw)));
  } catch (error) {
    console.error('A written answer was marked without the model.', error);
    return heuristicGrade(input);
  }
}

/** Marks an answer a second time. Null when there is nobody to: a second look by counting words would be no second look. */
export type SecondMarker = (input: AppealInput) => Promise<GradeResult | null>;

let secondMarker: SecondMarker = async (input) => {
  const model = modelFor('appeal');
  if (!model) return null;
  const raw = await model.complete({
    system: buildAppealSystemPrompt(),
    messages: [{ role: 'user', content: buildAppealUserPrompt(input) }],
    maxTokens: 500,
    jsonSchema: GRADE_JSON_SCHEMA,
  });
  return gradeResultSchema.parse(JSON.parse(extractJson(raw)));
};

/** A second look at a written answer that was marked wrong. It throws when the model fails: the first mark stands and the learner can ask again. */
export function secondLook(input: AppealInput): Promise<GradeResult | null> {
  return secondMarker(input);
}

/** Puts another second marker in, for tests. Gives back the one that was there. */
export function useSecondMarker(marker: SecondMarker): SecondMarker {
  const was = secondMarker;
  secondMarker = marker;
  return was;
}

export interface Given {
  selectedIndex?: number | undefined;
  answerText?: string | undefined;
}

export interface Marked {
  correct: boolean;
  selectedIndex: number | null;
  answerText: string | null;
  /** A written answer's mark, 0 to 5. */
  score: number | null;
  feedback: string | null;
}

/** Marks what was given against a question, whichever kind it is. Refuses an answer of the wrong kind. */
export async function mark(asked: typeof question.$inferSelect, given: Given): Promise<Marked> {
  if (asked.kind === 'mcq') {
    if (given.selectedIndex === undefined || asked.correctIndex === null || given.selectedIndex >= (asked.options?.length ?? 0)) {
      throw new Refused('bad_answer', 'Choose one of the answers.', 400);
    }
    return {
      correct: isCorrectMcq(asked.correctIndex, given.selectedIndex),
      selectedIndex: given.selectedIndex,
      answerText: null,
      score: null,
      feedback: null,
    };
  }
  if (!given.answerText) throw new Refused('bad_answer', 'Write an answer first.', 400);
  const graded = await gradeWritten({
    prompt: asked.prompt,
    expectedAnswer: asked.expectedAnswer ?? '',
    learnerAnswer: given.answerText,
  });
  return { correct: graded.correct, selectedIndex: null, answerText: given.answerText, score: graded.score, feedback: graded.feedback };
}
