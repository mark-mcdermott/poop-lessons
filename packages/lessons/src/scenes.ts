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
  /**
   * What somebody has gone through the scene and said it suits: the subject it belongs to ("swimming", for a
   * breaststroke kick) and others it fits. Any of these chooses the scene wherever it is named. They are kept
   * apart from what came with the picture (data/scene-subjects.json), so bringing a batch in again leaves them be.
   */
  subjects: z.array(z.string()).optional(),
  /**
   * Names that choose the scene only when one is the whole of what a course is called: a broad field ("sports"),
   * or a word with other meanings ("roots", "clouds") that would be wrong anywhere else.
   */
  whole: z.array(z.string()).optional(),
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

/** What has been said of scenes after they were drawn, by a scene's name. */
export const sceneSubjectsSchema = z.object({ scenes: z.record(z.string(), z.object({ subjects: z.array(z.string()), whole: z.array(z.string()) })) });
export type SceneSubjects = z.infer<typeof sceneSubjectsSchema>;

/** The catalog with what has been said of each scene since put with it. A scene nobody has gone through is as it came. */
export function withSubjects(catalog: readonly Scene[], said: SceneSubjects): Scene[] {
  return catalog.map((scene) => {
    const more = said.scenes[scene.id];
    return more ? { ...scene, subjects: more.subjects, whole: more.whole } : scene;
  });
}

// ---- Words --------------------------------------------------------------------

/**
 * The words of some text, small and plain, each brought back to the word it grew from: "Free kicks!" is
 * ["free", "kick"], and "Swimming" is ["swim"], so a scene of swimming suits a course on how to swim.
 */
export function sceneWords(text: string): string[] {
  return text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/['’]s\b/g, '')
    .split(/[^a-z0-9]+/)
    .filter((word) => word && !SMALL.has(word))
    .map(singular)
    .map(doing);
}

/** Words that join others and carry nothing: without them "Chords and inversions" has "chord inversions" in it, and "The Moon and its phases" has "moon phases". */
const SMALL = new Set(['a', 'an', 'and', 'the', 'of', 'in', 'on', 'for', 'to', 'its', 'their', 'your', 'with', 'or']);

function singular(word: string): string {
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && /(ss|x|z|ch|sh)es$/.test(word)) return word.slice(0, -2);
  if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
  return word;
}

/** Words that end in "ing" and are not a doing of anything: left as they are. */
const NOT_DOING = new Set([
  ...['evening', 'morning', 'ceiling', 'wedding', 'pudding', 'sibling', 'during', 'herring', 'earring', 'viking', 'beijing', 'nothing', 'something', 'anything', 'everything', 'lightning'],
  // And doings whose plain word means something else as well: a lesson on the water cycle is not one on cycling,
  // rows in a table are not rowing, a deep dive is not diving, and training a model has nothing to do with trains.
  ...['cycling', 'rowing', 'bowling', 'curling', 'diving', 'fencing', 'bouldering', 'surveying', 'tiling', 'landscaping', 'plumbing', 'boxing', 'running'],
  ...['putting', 'posting', 'spotting', 'acting', 'interpreting', 'training', 'weathering', 'castling', 'batting', 'pitching', 'blocking', 'carving', 'bowing', 'tuning', 'sprinting'],
]);

/** What is left of a doing whose plain word may have ended in an "e" that the "ing" took: "bak" of baking. It is marked, to be matched with care. */
const CUT = '~';

/**
 * A doing brought back to what is done: "swimming" to "swim", "painting" to "paint". Where a letter was doubled
 * to make it, the plain word is certain. Otherwise the plain word may have lost an "e" ("baking" is from "bake",
 * "reading" from "read"), and with no dictionary to say which, what is left is marked and `same` allows either.
 * A word too short to have been a doing ("king", "spring") is left alone.
 */
function doing(word: string): string {
  if (!word.endsWith('ing') || NOT_DOING.has(word)) return word;
  const stem = word.slice(0, -3);
  if (stem.length < 3 || !/[aeiouy]/.test(stem)) return word;
  const last = stem.at(-1)!;
  if (last === stem.at(-2) && !'lsz'.includes(last)) return stem.slice(0, -1);
  return `${stem}${CUT}`;
}

/** Whether two words, as `sceneWords` gives them, are the same word: "bak~" (of baking) is "bake", and "read~" is "read". */
function same(a: string, b: string): boolean {
  if (a === b) return true;
  const plain = (word: string) => (word.endsWith(CUT) ? word.slice(0, -1) : null);
  const [cutA, cutB] = [plain(a), plain(b)];
  if (cutA !== null && cutB === null) return b === cutA || b === `${cutA}e`;
  if (cutB !== null && cutA === null) return a === cutB || a === `${cutB}e`;
  return false;
}

/** Whether the words of a tag are in some text, together and in order. */
function has(text: string[], tag: string[]): boolean {
  if (tag.length === 0 || tag.length > text.length) return false;
  for (let at = 0; at <= text.length - tag.length; at += 1) {
    if (tag.every((word, index) => same(text[at + index]!, word))) return true;
  }
  return false;
}

/** Whether a word is one of a set, by the same reckoning: "measure" is in a set that has "measuring". */
function among(set: ReadonlySet<string>, word: string): boolean {
  if (set.has(word)) return true;
  for (const other of set) if (same(other, word)) return true;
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
      // And words that are something else in another subject: square roots, cloud computing, leaf nodes, the greenhouse effect.
      'roots leaves clouds juggling animation greenhouse interpreting hurdles squash clarification',
    ].join(' '),
  ),
);

interface Tagged {
  scene: Scene;
  /** The topic it shows, what it has been said to suit, and the many-worded topics that came with it: any one of these is enough. */
  sure: { words: string[]; main: boolean }[];
  /** Words that only add weight. */
  loose: string[][];
  metaphors: string[][];
  /** Names that choose it only as the whole of a course's name. */
  whole: string[][];
}

function tagged(scene: Scene): Tagged {
  const out: Tagged = { scene, sure: [], loose: [], metaphors: [], whole: [] };
  const topic = sceneWords(scene.topic);
  if (topic.length === 1 && among(LOOSE, topic[0]!)) out.loose.push(topic);
  else out.sure.push({ words: topic, main: true });
  // Each word of a topic of several adds weight too. In a course on the guitar, the lesson called "Tuning" is the
  // one for the scene of guitar tuning, and "Fingerstyle" the one for fingerstyle guitar.
  if (topic.length > 1) for (const word of topic) out.loose.push([word]);
  // What somebody went through and said it suits is taken at its word, one word or several.
  const said = (scene.subjects ?? []).map(sceneWords).filter((words) => words.length > 0);
  for (const words of said) out.sure.push({ words, main: false });
  for (const tag of scene.related) {
    const words = sceneWords(tag);
    if (words.length === 0 || said.some((other) => other.join(' ') === words.join(' '))) continue;
    // A tag of several words that came with the picture is plain enough to trust. One of a single word is not:
    // whoever drew a balance beam tagged it "balance", and a lesson on work-life balance is not about a beam.
    // So a single word only adds weight, until somebody has said it is a subject.
    if (words.length > 1) out.sure.push({ words, main: false });
    else out.loose.push(words);
  }
  out.whole = (scene.whole ?? []).map(sceneWords).filter((words) => words.length > 0);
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
/** A scene whose field is the whole of what the course is called: less than any scene the course names more closely. */
const WHOLE = 30;
/** A loose word in a lesson's own title, for a scene something surer already points at: "The serve", in a course on tennis. */
const LOOSE_OWN = 70;
/** Small: it settles which of two like scenes, and never lifts a scene over one whose own topic is named. */
const LOOSE_ADDS = 4;
/** A tag of more words is a closer fit than one of fewer, whatever kind each is: "binary search" before "binary", "drum programming" before "programming". */
const PER_WORD = 25;

/** What a lesson is, to be found a scene: its title and what it sets out to do. */
export interface SceneLesson {
  title: string;
  aim: string;
}

/** Words in a course's name that say how it is taught, not what it is about. */
const FILLER = new Set(sceneWords('intro introduction introductory basics beginner guide learn learning how about 101 fundamentals essentials overview complete crash course all everything world understanding explained'));

interface Fit {
  scene: Scene;
  /** How well it fits this lesson in particular. Zero if only the course points at it. */
  own: number;
  /** How well it fits the course the lesson is in. */
  shared: number;
}

function fits(scenes: Tagged[], course: string[], core: string, lesson: SceneLesson): Fit[] {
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
    if (entry.whole.some((words) => words.join(' ') === core)) shared = Math.max(shared, WHOLE);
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
  // What the course is called with the words that only say how it is taught taken off: "Sports for beginners" is "sport".
  const core = courseWords.filter((word) => !among(FILLER, word)).join(' ');
  const all = lessons.map((lesson) => fits(scenes, courseWords, core, lesson));
  const chosen: (Scene | null)[] = lessons.map(() => null);
  const used = new Set<string>();

  // Each lesson's own, best fit first across the whole course.
  // Where two lessons want a scene equally, the one with fewer to choose from has it: "Pyramids" before "Pharaohs",
  // which the Sphinx suits as well.
  const choices = all.map((list) => list.filter((fit) => fit.own > 0).length);
  const wants = all
    .flatMap((list, at) => list.filter((fit) => fit.own > 0).map((fit) => ({ at, fit })))
    .sort((a, b) => b.fit.own - a.fit.own || choices[a.at]! - choices[b.at]! || b.fit.shared - a.fit.shared || a.at - b.at || a.fit.scene.id.localeCompare(b.fit.scene.id));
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

