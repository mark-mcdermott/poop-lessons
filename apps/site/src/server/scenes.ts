// The Professor's scenes, as lessons are given them. The catalog (what each picture shows, and whether it has
// been passed for use) is written by `pnpm scenes:add` and read here, on the server only: a browser is sent the
// one scene its lesson opens with, never the list.

import { scenesFor, sceneSchema, sceneSubjectsSchema, sceneView, withSubjects, type Scene, type SceneLesson, type SceneView } from '@pooplessons/lessons';
import { PROFESSOR_CAPITAL } from '../brand';
import catalog from '../../../../packages/lessons/data/scenes.json';
import said from '../../../../packages/lessons/data/scene-subjects.json';

// What each picture came with, and with it what has since been said it suits (see `withSubjects`).
const SCENES: readonly Scene[] = withSubjects(
  catalog.scenes.flatMap((entry) => {
    const read = sceneSchema.safeParse(entry);
    return read.success ? [read.data] : [];
  }),
  sceneSubjectsSchema.parse(said),
);

/**
 * The scene the lesson at that place in its course opens with, or null if none fits it. It is worked out from
 * the whole course each time, since which scene a lesson has depends on which its neighbours took; nothing is
 * kept, so a lesson gets a better picture the day one is drawn for it.
 */
export function sceneForLesson(course: string, lessons: readonly SceneLesson[], position: number): SceneView | null {
  const found = scenesFor(SCENES, course, lessons)[position];
  return found ? sceneView(found, PROFESSOR_CAPITAL) : null;
}
