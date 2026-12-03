import { z } from 'zod';
import { HOUSE_ENGLISH } from './generation';

// The tutor: questions answered about the segment on the screen. The prompt
// and the contract are here; the call to a model is the server's. From
// Fullstack Wolfpack's `core/tutor.ts`.
//
// What makes a tutor good is GROUNDING: it answers about what the learner is
// looking at, and is not a chat window that happens to be on the page.

export const TUTOR_MODES = ['hint', 'explain', 'example', 'why_wrong', 'chat'] as const;
export type TutorMode = (typeof TUTOR_MODES)[number];

export interface TutorContext {
  course: string;
  lessonTitle: string;
  segmentTitle: string;
  segmentBody: string;
}

export const tutorMessageSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().min(1).max(4000),
});
export type TutorMessage = z.infer<typeof tutorMessageSchema>;

/** The segment is named by its id and loaded by the server, so a page cannot ground the tutor in something else. */
export const tutorRequestSchema = z.object({
  segmentId: z.uuid(),
  mode: z.enum(TUTOR_MODES).default('chat'),
  messages: z.array(tutorMessageSchema).min(1).max(20),
});
export type TutorRequest = z.infer<typeof tutorRequestSchema>;

export interface Tutor {
  reply(context: TutorContext, messages: TutorMessage[], mode: TutorMode): Promise<string>;
}

const MODE_GUIDANCE: Record<TutorMode, string> = {
  hint: 'The learner is stuck. Give ONE small hint that moves them on. Do not give the whole answer.',
  explain: 'Explain the idea again a different way: simpler, with a fresh comparison.',
  example: 'Give one concrete, small example of the idea.',
  why_wrong: 'The learner got a question wrong. Explain kindly WHY their answer is wrong and what the right idea is.',
  chat: "Answer the learner's question about this lesson.",
};

export function buildTutorSystemPrompt(context: TutorContext, mode: TutorMode): string {
  return [
    `You are the tutor in Poop Lessons, a friendly and brief guide helping someone learn "${context.course}".`,
    `They are on the lesson "${context.lessonTitle}", at the part called "${context.segmentTitle}".`,
    'Ground every answer in the lesson text below. If they ask about something',
    'outside it, answer in a sentence and bring them back to the lesson.',
    'Prefer a guiding question or a small hint to handing over the answer,',
    'but do not hold back help from someone plainly stuck. Keep replies to a few',
    'sentences. If you are not sure something is true, say so.',
    HOUSE_ENGLISH,
    `\nMode: ${MODE_GUIDANCE[mode]}`,
    `\n--- LESSON TEXT ---\n${context.segmentBody}\n--- END ---`,
  ].join(' ');
}
