// A course that was written away from the site, by `pnpm sample:course`, and is to be put into an account so it can
// be taken like any other. It is the same plan and the same lessons the site's writer gives, so it is checked by
// the same rules as what a model sends back.

import { z } from 'zod';
import { DEPTHS, DIFFICULTIES, generatedLessonSchema, generatedOutlineSchema, TOPIC_MAX_LENGTH } from './generation';

/** One of the nine: a plan, and its lessons in order. A lesson that did not come back is null, and is written when it is reached. */
export const sampledCourseSchema = z.object({
  difficulty: z.enum(DIFFICULTIES),
  depth: z.enum(DEPTHS),
  model: z.string().min(1).max(100),
  outline: generatedOutlineSchema,
  lessons: z.array(generatedLessonSchema.nullable()).max(20),
});
export type SampledCourse = z.infer<typeof sampledCourseSchema>;

/** What is sent to put one sampled course into an account: the topic it was asked for as, and the course. */
export const importSampleRequestSchema = z.object({
  topic: z.string().trim().min(1).max(TOPIC_MAX_LENGTH),
  course: sampledCourseSchema,
});
export type ImportSampleRequest = z.infer<typeof importSampleRequestSchema>;

/** What `pnpm sample:course` leaves in courses.json. A course whose plan never came back has no outline and is passed over. */
export const sampleFileSchema = z.object({
  topic: z.string().trim().min(1),
  courses: z.array(z.object({ difficulty: z.string(), depth: z.string(), outline: z.unknown().nullable() }).passthrough()),
});
