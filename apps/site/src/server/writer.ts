import {
  buildLessonPrompt,
  buildOutlinePrompt,
  can,
  DEFAULT_DEPTH,
  extractJson,
  formatOf,
  LESSON_JSON_SCHEMA,
  lessonIsUsable,
  lessonStructureIssues,
  parseGeneratedLesson,
  parseGeneratedOutline,
  SITTING,
  TopicRefused,
  WRITER_SYSTEM_PROMPT,
  type Depth,
  type GeneratedLesson,
  type LessonWriter,
  type Tier,
} from '@pooplessons/lessons';
import { modelFor, type Job, type Model } from './llm';

/** How often a lesson is asked for again when what came back cannot be used. */
const ATTEMPTS = 2;

/**
 * A writer on a model. A reply that is not JSON, or is a lesson with nothing
 * to read or nothing to answer, is asked for once more before it counts as a
 * failure. A refusal of the topic is never asked for again.
 */
export function writerOn(model: Pick<Model, 'complete'>): LessonWriter {
  async function ask<T>(prompt: string, maxTokens: number, read: (raw: unknown) => T, usable: (value: T) => boolean, jsonSchema?: object): Promise<T> {
    const went: string[] = [];
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      try {
        const text = await model.complete({
          system: WRITER_SYSTEM_PROMPT,
          messages: [{ role: 'user', content: prompt }],
          maxTokens,
          json: true,
          // The first try holds the model to the shape, so what comes back always parses. The second
          // asks the plain way: if the shape itself were ever what a model choked on, lessons still get written.
          ...(jsonSchema && attempt === 0 ? { jsonSchema } : {}),
          // Likewise the first try says how hard to think: enough to plan a lesson, not so much that it is slow
          // to come. The second leaves that to the model, in case a model is ever set that takes no such setting.
          ...(attempt === 0 ? { effort: 'medium' as const } : {}),
        });
        const value = read(JSON.parse(extractJson(text)));
        if (usable(value)) return value;
        went.push('What the model wrote could not be used as it was.');
      } catch (error) {
        if (error instanceof TopicRefused) throw error;
        went.push(error instanceof Error ? error.message : String(error));
      }
    }
    // Both tries, in order: the second alone would hide why the first one failed.
    throw new Error(went.map((why, index) => `Try ${index + 1}: ${why}`).join(' '));
  }

  return {
    outline: (request) => ask(buildOutlinePrompt(request), 1500, parseGeneratedOutline, () => true),
    lesson: async (request) => {
      const lesson = await ask<GeneratedLesson>(buildLessonPrompt(request), SITTING[request.depth ?? DEFAULT_DEPTH].maxTokens, parseGeneratedLesson, lessonIsUsable, LESSON_JSON_SCHEMA);
      // Not a reason to refuse the lesson, but worth knowing about: this is where a prompt is going wrong.
      const issues = lessonStructureIssues(lesson);
      if (issues.length > 0) console.warn(`Lesson "${lesson.title}" came back with a shape problem: ${issues.join('; ')}`);
      return lesson;
    },
  };
}

export interface NamedWriter {
  writer: LessonWriter;
  /** The name of the model behind it. */
  model: string;
}

let standIn: NamedWriter | null = null;

/** Puts a writer in the model's place, or takes it out again with null. Only tests call this. */
export function useWriter(writer: NamedWriter | null): void {
  standIn = writer;
}

/**
 * Which model writes for an account. The free plan's lessons are all written
 * by the everyday model. Pro's are written by a stronger one, and by the
 * strongest when the lesson is a chapter of a textbook: a chapter asks more
 * of whoever writes it than a few short steps do, and thin writing shows.
 */
export function writingJob(tier: Tier, depth?: Depth): Job {
  if (!can(tier, 'stronger_writer')) return 'lesson';
  return depth && formatOf(depth) === 'chapter' ? 'textbook' : 'pro';
}

/**
 * The writer for an account on this plan and the name of the model behind it,
 * or null while the site has no model key. With no plan given it is the
 * everyday one, which is enough for asking whether there is a writer at all.
 */
export function getWriter(tier: Tier = 'free', depth?: Depth): NamedWriter | null {
  if (standIn) return standIn;
  const model = modelFor(writingJob(tier, depth));
  return model ? { writer: writerOn(model), model: model.name } : null;
}
