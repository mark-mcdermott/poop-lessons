import { describe, expect, it } from 'vitest';
import { scenePath, scenesFor, sceneView, sceneWords, type Scene } from '../src/scenes';

const scene = (id: string, topic: string, related: string[] = [], metaphors: string[] = [], approved = true): Scene => ({
  id,
  title: id,
  collection: 'Test',
  topic,
  related,
  metaphors,
  brief: `Poo does something with ${topic}.`,
  approved,
  width: 600,
  height: 600,
  revision: 1,
});

const CATALOG: Scene[] = [
  scene('chess-fork', 'chess', ['knight fork', 'chess tactics'], ['planning ahead', 'strategy']),
  scene('tennis-serve', 'tennis', ['serve', 'racket sports']),
  scene('binary', 'binary', ['base two', 'bits']),
  scene('binary-search-books', 'binary search', ['algorithms']),
  scene('moon-phases', 'Moon', ['moon phases', 'astronomy', 'orbit']),
  scene('conductor', 'conducting', ['orchestra', 'baton']),
  scene('feedback-note', 'feedback', ['critique']),
  scene('cells', 'cells', ['organelles', 'microscopy']),
  scene('loops-track', 'loops', ['programming']),
  scene('functions-machine', 'functions', ['programming']),
  scene('robot-maze', 'programming', ['algorithms']),
  scene('baker', 'baking', ['sourdough', 'bread']),
  scene('colosseum', 'Colosseum', ['Rome', 'Roman Empire']),
];
const L = (title: string, aim = '') => ({ title, aim });
const ids = (course: string, lessons: { title: string; aim: string }[], catalog = CATALOG) => scenesFor(catalog, course, lessons).map((found) => found?.id ?? null);

describe('the words of a title', () => {
  it('are small, plain and singular, without the words that only join', () => {
    expect(sceneWords('The Moon and its Phases!')).toEqual(['moon', 'phase']);
    expect(sceneWords("Rome's galleries")).toEqual(['rome', 'gallery']);
    expect(sceneWords('Café classes & boxes')).toEqual(['cafe', 'class', 'box']);
  });
});

describe('a scene for each lesson', () => {
  it('gives a lesson the scene its own title names', () => {
    expect(ids('Space', [L('The Sun'), L('The Moon and its phases'), L('Comets')])).toEqual([null, 'moon-phases', null]);
  });

  it('finds a topic in what a lesson sets out to do', () => {
    expect(ids('Sport science', [L('Spin', 'Explain why a tennis ball dips when hit with topspin.')])).toEqual(['tennis-serve']);
  });

  it('shares out the scenes that fit the course among lessons that name nothing', () => {
    expect(ids('Chess for beginners', [L('Why it matters'), L('The centre')])).toEqual(['chess-fork', null]);
  });

  it('never uses a scene twice in a course', () => {
    const got = ids('Chess', [L('Chess openings'), L('Chess endings'), L('Chess tactics')]);
    expect(got.filter(Boolean)).toHaveLength(1);
  });

  it('gives a scene to the lesson it fits best, not the first that could take it', () => {
    expect(ids('Tennis for beginners', [L('The grip'), L('The serve'), L('Footwork')])).toEqual([null, 'tennis-serve', null]);
  });

  it('prefers the tag of more words: binary search before binary', () => {
    expect(ids('Algorithms', [L('Binary search'), L('Binary numbers')])).toEqual(['binary-search-books', 'binary']);
  });

  it('does not let a word of several meanings choose a picture by itself', () => {
    expect(ids('How electricity works', [L('Conducting and insulating materials')])).toEqual([null]);
    expect(ids('Climate', [L('What a feedback loop is')])).toEqual([null]);
    expect(ids('Spreadsheet basics', [L('Cells, rows and columns'), L('Formulas and functions')])).toEqual([null, null]);
    expect(ids('How the internet works', [L('How servers serve a page')])).toEqual([null]);
  });

  it('lets such a word place a scene that something surer already points at', () => {
    expect(ids('The orchestra', [L('Strings'), L('Conducting')])).toEqual([null, 'conductor']);
    expect(ids('Intro to programming', [L('Variables'), L('Loops'), L('Functions')])).toEqual(['robot-maze', 'loops-track', 'functions-machine']);
  });

  it('takes an idea from a title only in a course with no scene of its own, and only from a tag of several words', () => {
    expect(ids('Decision-making', [L('Planning ahead'), L('Strategy')])).toEqual(['chess-fork', null]);
    // In a course that has its own scenes, an idea is not reached for.
    expect(ids('Baking', [L('Planning ahead')])).toEqual(['baker']);
  });

  it('never shows a scene that has not been approved', () => {
    const waiting = CATALOG.map((entry) => ({ ...entry, approved: false }));
    expect(ids('Chess', [L('Knight forks')], waiting)).toEqual([null]);
  });

  it('gives the same answer every time, and none to a course with no lessons', () => {
    const lessons = [L('The Colosseum'), L('Roads'), L('Bread and circuses')];
    expect(ids('The Roman Empire', lessons)).toEqual(ids('The Roman Empire', lessons));
    expect(ids('Chess', [])).toEqual([]);
  });
});

describe('a scene as a page is given it', () => {
  it('says where its picture is and what it shows', () => {
    const view = sceneView({ ...scene('baker', 'baking'), title: 'Scoring a loaf' }, 'The Professor');
    expect(view).toEqual({ id: 'baker', width: 600, height: 600, alt: 'The Professor: Scoring a loaf.' });
    expect(scenePath(view)).toBe('/professor/scene/baker.webp');
  });
});
