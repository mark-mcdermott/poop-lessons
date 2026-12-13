// The Professor at something: taking a free throw, scoring a loaf, measuring a pyramid's shadow. A lesson opens
// with one of these when one fits what it is about, in place of the handful of poses every lesson shared.
//
// Each scene is tagged by whoever drew it: the topic it shows, topics near it, and the ideas it could stand for.
// Fitting one to a lesson is done here by the words alone, with no model asked, so it costs nothing, gives the
// same answer every time, and can be tested. It is cautious on purpose. A picture that does not fit is worse than
// the old pose: a lesson on feedback loops in the climate should not open with the Professor writing a note to a
// colleague. So a word that means several things never chooses a picture by itself, and where nothing fits
// plainly a lesson keeps the pose it had.

import { z } from 'zod';

export const sceneSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  title: z.string(),
  collection: z.string(),
  /** What the picture shows. */
  topic: z.string(),
  /** Topics near it, which it also suits. */
  related: z.array(z.string()),
  /** Ideas it could stand for, when no picture shows the topic itself. */
  metaphors: z.array(z.string()),
  /** What is in the picture, as it was asked for of whoever drew it. */
  brief: z.string(),
  /** Only a scene somebody has looked at and passed is ever shown. */
  approved: z.boolean(),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  revision: z.number().int().positive(),
});
export type Scene = z.infer<typeof sceneSchema>;

/** A scene as a lesson's page is given it: where the picture is, its shape, and what it shows. */
export interface SceneView {
  id: string;
  width: number;
  height: number;
  alt: string;
}

/** Where a scene's picture is kept. The revision is in the address so that a redrawn scene is fetched afresh. */
export function scenePath(scene: Pick<Scene, 'id'>): string {
  return `/professor/scene/${scene.id}.webp`;
}

/** `who` is what the mascot is called on the page: the site says, since this package knows no brand. */
export function sceneView(scene: Scene, who: string): SceneView {
  // Its title says what he is doing in the fewest words ("Scoring a loaf"): the brief is written for whoever draws it.
  return { id: scene.id, width: scene.width, height: scene.height, alt: `${who}: ${scene.title.replace(/\.$/, '')}.` };
}

// ---- Words --------------------------------------------------------------------

/** The words of some text, small and plain, with a plural brought back to its singular: "Free kicks!" is ["free", "kick"]. */
export function sceneWords(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !SMALL.has(word))
    .map(singular);
}

/** Words that join others and carry nothing: without them "Chords and inversions" has "chord inversions" in it, and "The Moon and its phases" has "moon phases". */
const SMALL = new Set(['a', 'an', 'and', 'the', 'of', 'in', 'on', 'for', 'to', 'its', 'their', 'your', 'with', 'or']);

function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

/** Whether the words of a tag are in some text, together and in order. */
function has(text: string[], tag: string[]): boolean {
  if (tag.length === 0 || tag.length > text.length) return false;
  for (let at = 0; at <= text.length - tag.length; at += 1) {
    if (tag.every((word, index) => text[at + index] === word)) return true;
  }
  return false;
}

/**
 * Single words that mean more than one thing, or turn up in passing in writing about anything. "Conducting" is an
 * orchestra's and also a wire's; "cells" are biology's and a spreadsheet's; "area", "moving" and "feedback" are in
 * every other sentence. One of these alone never chooses a picture. It only adds weight to a scene that something
 * surer has already pointed at.
 */
const LOOSE = new Set(
  sceneWords(
    [
      'area boundaries cells cleaning feedback film functions loops moving pencils queues stacks springs sampling conducting',
      'milestones deadlines notifications estimation backups checklists distributions recipes prism',
      'algorithms angles architecture attention batting bits blocking calendar collaboration communication composition',
      'compromise conflict counting crew critique density drafting editing flight force habits hardware iteration',
      'learning library lift limits lunch mass measurement measuring memory motion notes organization packing performance',
      'period pitch pitching planning practice production progress records reflection repair rest routines saving savings',
      'scheduling serve sets solutions storage study supplies surfaces tape timer trends',
      // And whole fields, which say what shelf a lesson is on and not what it is about.
      'music cooking painting geometry astronomy weather planets stars theater cinema',
    ].join(' '),
  ),
);

interface Tagged {
  scene: Scene;
  /** The topic it shows and the many-worded topics near it: any one of these is enough. */
  sure: { words: string[]; main: boolean }[];
  /** Single words near it that mean one thing: enough, but they count for less. */
  near: string[][];
  /** Words that only add weight. */
  loose: string[][];
  metaphors: string[][];
}

function tagged(scene: Scene): Tagged {
  const out: Tagged = { scene, sure: [], near: [], loose: [], metaphors: [] };
  const topic = sceneWords(scene.topic);
  if (topic.length === 1 && LOOSE.has(topic[0]!)) out.loose.push(topic);
  else out.sure.push({ words: topic, main: true });
  for (const tag of scene.related) {
    const words = sceneWords(tag);
    if (words.length === 0) continue;
    if (words.length > 1) out.sure.push({ words, main: false });
    else if (LOOSE.has(words[0]!)) out.loose.push(words);
    else out.near.push(words);
  }
  // An idea is only taken from a tag of several words: "planning ahead", "root cause". One word is too easily
  // the lesson's own subject by another meaning ("attention", "strategy", "timing").
  out.metaphors = scene.metaphors.map(sceneWords).filter((words) => words.length > 1);
  return out;
}

// How much a match counts, by where the words were found. A lesson's own title says most about it; what it sets
// out to do says a good deal; the course it is in says something about every lesson alike.
const WHERE = { title: 1, aim: 0.6, course: 0.4 } as const;
const SURE_MAIN = 100;
const SURE = 80;
const NEAR = 50;
/** A loose word in a lesson's own title, for a scene something surer already points at: "The serve", in a course on tennis. */
const LOOSE_OWN = 70;
const LOOSE_ADDS = 10;
/** A tag of more words is a closer fit than one of fewer: "binary search" before "binary", "film photography" before "photography". */
const PER_WORD = 6;

/** What a lesson is, to be found a scene: its title and what it sets out to do. */
export interface SceneLesson {
  title: string;
  aim: string;
}

interface Fit {
  scene: Scene;
  /** How well it fits this lesson in particular. Zero if only the course points at it. */
  own: number;
  /** How well it fits the course the lesson is in. */
  shared: number;
}

function fits(scenes: Tagged[], course: string[], lesson: SceneLesson): Fit[] {
  const title = sceneWords(lesson.title);
  const aim = sceneWords(lesson.aim);
  const out: Fit[] = [];
  for (const entry of scenes) {
    let own = 0;
    let shared = 0;
    for (const tag of entry.sure) {
      const worth = (tag.main ? SURE_MAIN : SURE) + (tag.words.length - 1) * PER_WORD;
      own = Math.max(own, has(title, tag.words) ? worth * WHERE.title : 0, has(aim, tag.words) ? worth * WHERE.aim : 0);
      shared = Math.max(shared, has(course, tag.words) ? worth * WHERE.course : 0);
    }
    for (const words of entry.near) {
      own = Math.max(own, has(title, words) ? NEAR * WHERE.title : 0, has(aim, words) ? NEAR * WHERE.aim : 0);
      shared = Math.max(shared, has(course, words) ? NEAR * WHERE.course : 0);
    }
    if (own + shared === 0) continue;
    // Only now do the loose words count, for a scene something surer has pointed at. One in the lesson's own
    // title makes the scene this lesson's: in a course on tennis, "The serve" is the lesson for the serve.
    if (entry.loose.some((words) => has(title, words))) own = Math.max(own, LOOSE_OWN);
    const adds = entry.loose.filter((words) => has(title, words) || has(aim, words) || has(course, words)).length * LOOSE_ADDS;
    out.push({ scene: entry.scene, own: own > 0 ? own + adds : 0, shared: shared > 0 ? shared + adds : 0 });
  }
  return out;
}

/**
 * A scene for each lesson of a course, or null where none fits. No scene is used twice in a course: that it was
 * the same picture every time is what these are here to mend.
 *
 * A scene that fits a lesson in particular goes to that lesson; where two lessons want the same one, the better
 * fit has it. Then the scenes that fit the course as a whole are shared out, in order, among the lessons still
 * without. A lesson nothing fits by its topic may still be given a scene for an idea it names outright in its
 * title, when its course has no scenes of its own at all.
 */
export function scenesFor(catalog: readonly Scene[], course: string, lessons: readonly SceneLesson[]): (Scene | null)[] {
  const scenes = catalog.filter((scene) => scene.approved).map(tagged);
  const courseWords = sceneWords(course);
  const all = lessons.map((lesson) => fits(scenes, courseWords, lesson));
  const chosen: (Scene | null)[] = lessons.map(() => null);
  const used = new Set<string>();

  // Each lesson's own, best fit first across the whole course.
  const wants = all
    .flatMap((list, at) => list.filter((fit) => fit.own > 0).map((fit) => ({ at, fit })))
    .sort((a, b) => b.fit.own - a.fit.own || b.fit.shared - a.fit.shared || a.at - b.at || a.fit.scene.id.localeCompare(b.fit.scene.id));
  for (const { at, fit } of wants) {
    if (chosen[at] || used.has(fit.scene.id)) continue;
    chosen[at] = fit.scene;
    used.add(fit.scene.id);
  }

  // Then the course's, shared out among the rest.
  const courseFits = (all[0] ?? []).filter((fit) => fit.shared > 0).sort((a, b) => b.shared - a.shared || a.scene.id.localeCompare(b.scene.id));
  let next = 0;
  for (let at = 0; at < lessons.length; at += 1) {
    if (chosen[at]) continue;
    while (next < courseFits.length && used.has(courseFits[next]!.scene.id)) next += 1;
    const fit = courseFits[next];
    if (!fit) break;
    chosen[at] = fit.scene;
    used.add(fit.scene.id);
  }

  // And an idea named outright, only in a course no scene shows the topic of.
  if (used.size === 0) {
    lessons.forEach((lesson, at) => {
      const title = sceneWords(lesson.title);
      const found = scenes
        .filter((entry) => !used.has(entry.scene.id) && entry.metaphors.some((words) => has(title, words)))
        .sort((a, b) => a.scene.id.localeCompare(b.scene.id))[0];
      if (!found) return;
      chosen[at] = found.scene;
      used.add(found.scene.id);
    });
  }
  return chosen;
}

