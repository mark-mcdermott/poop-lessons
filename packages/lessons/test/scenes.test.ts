import { describe, expect, it } from 'vitest';
import catalogData from '../data/scenes.json';
import saidData from '../data/scene-subjects.json';
import { scenePath, scenesFor, sceneSchema, sceneSubjectsSchema, sceneView, sceneWords, withSubjects, type Scene } from '../src/scenes';

const scene = (id: string, topic: string, related: string[] = [], metaphors: string[] = [], approved = true, subjects: string[] = [], whole: string[] = []): Scene => ({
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
  subjects,
  whole,
});

const CATALOG: Scene[] = [
  scene('chess-fork', 'chess', ['knight fork', 'chess tactics'], ['planning ahead', 'strategy']),
  scene('tennis-serve', 'tennis', ['serve', 'racket sports']),
  scene('binary', 'binary', ['base two', 'bits']),
  scene('binary-search-books', 'binary search', ['algorithms']),
  scene('moon-phases', 'Moon', ['moon phases', 'astronomy', 'orbit']),
  scene('conductor', 'conducting', ['orchestra', 'baton'], [], true, ['orchestra']),
  scene('feedback-note', 'feedback', ['critique']),
  scene('cells', 'cells', ['organelles', 'microscopy']),
  scene('loops-track', 'loops', ['programming'], [], true, ['programming']),
  scene('functions-machine', 'functions', ['programming'], [], true, ['programming']),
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

describe('words brought back to what they grew from', () => {
  const swim = [scene('swim', 'swimming'), scene('bake', 'baking'), scene('ski', 'skiing'), scene('paint', 'watercolor painting')];

  it('takes a doing and its plain word as the same word, either way round', () => {
    expect(ids('How to swim', [L('Your first lap')], swim)).toEqual(['swim']);
    expect(ids('Swimming', [L('Your first lap')], swim)).toEqual(['swim']);
    expect(ids('Learn to bake', [L('Bread')], swim)).toEqual(['bake']);
    expect(ids('Baking bread', [L('Flour')], swim)).toEqual(['bake']);
    expect(ids('Ski trips', [L('Packing')], swim)).toEqual(['ski']);
    expect(ids('Watercolor paints', [L('Washes')], swim)).toEqual(['paint']);
  });

  it('leaves alone a doing whose plain word means something else', () => {
    const risky = [scene('cycling', 'cycling'), scene('rowing', 'rowing'), scene('diving', 'diving'), scene('curling', 'curling'), scene('weathering', 'weathering'), scene('king', 'kings')];
    expect(ids('Earth science', [L('The water cycle'), L('Rows and columns'), L('A deep dive'), L('Bicep curls'), L('Weather fronts'), L('Rings of Saturn')], risky)).toEqual([null, null, null, null, null, null]);
    expect(ids('Cycling', [L('Gears')], risky)).toEqual(['cycling']);
  });
});

describe('what a scene has been said to suit', () => {
  const beam = scene('beam', 'gymnastics', ['balance beam', 'balance'], [], true, ['balance beam'], ['sports']);
  const stroke = scene('stroke', 'breaststroke', ['glide'], [], true, ['swimming', 'water sports'], ['sports']);
  const roots = scene('roots', 'roots', ['soil'], [], true, ['plant roots', 'botany'], ['roots', 'plants']);
  const some = [beam, stroke, roots];

  it('does not let a single word that came with the picture choose it', () => {
    expect(ids('Wellbeing', [L('Work-life balance'), L('The glide path')], some)).toEqual([null, null]);
  });

  it('lets a subject somebody gave it choose it, one word or several', () => {
    expect(ids('Swimming', [L('Getting started')], some)).toEqual(['stroke']);
    expect(ids('Summer fun', [L('Water sports')], some)).toEqual(['stroke']);
    expect(ids('How to swim', [L('Kicking')], some)).toEqual(['stroke']);
  });

  it('takes a broad or doubtful name only as the whole of what a course is called', () => {
    expect(ids('Sports', [L('One'), L('Two'), L('Three')], some)).toEqual(['beam', 'stroke', null]);
    expect(ids('Intro to sports', [L('One')], some)).toEqual(['beam']);
    expect(ids('Sports psychology', [L('Nerves')], some)).toEqual([null]);
    expect(ids('Roots', [L('What they do')], some)).toEqual(['roots']);
    expect(ids('Algebra', [L('Square roots')], some)).toEqual([null]);
    expect(ids('Botany', [L('Leaves')], some)).toEqual(['roots']);
  });

  it('puts what was said with the scenes it was said of, and leaves the rest as they came', () => {
    const [first, second] = withSubjects([scene('a', 'apples'), scene('b', 'bees')], { scenes: { a: { subjects: ['fruit'], whole: ['food'] } } });
    expect([first!.subjects, first!.whole, second!.subjects]).toEqual([['fruit'], ['food'], []]);
  });
});

describe('the catalog as it is', () => {
  const real = withSubjects(
    catalogData.scenes.map((entry) => sceneSchema.parse(entry)),
    sceneSubjectsSchema.parse(saidData),
  );
  const got = (course: string, ...titles: string[]) => ids(course, titles.map((title) => L(title)), real);

  it('has only been told of scenes it has', () => {
    const known = new Set(real.map((entry) => entry.id));
    expect(Object.keys(saidData.scenes).filter((id) => !known.has(id))).toEqual([]);
  });

  it('finds a subject by any form of its name', () => {
    expect(got('How to swim', 'Breaststroke', 'Freestyle swimming', 'Flip turns')).toEqual(['swim-breaststroke', 'swim-freestyle', 'swim-flip-turn']);
    expect(got('Learn to bake', 'Starters').every(Boolean)).toBe(true);
    expect(got('Ancient Greece', 'The city-states')).toEqual(['parthenon-columns']);
    expect(got('Sports', 'One', 'Two').every(Boolean)).toBe(true);
    expect(got('French pronunciation', 'The French r', 'Nasal vowels')[0]).toBe('minimal-pair');
    expect(got('The printing press', 'Gutenberg')).toEqual(['printing-press-type']);
    expect(got('History', 'One', 'Two').every(Boolean)).toBe(true);
  });

  it('does not reach for a scene on a word that means something else here', () => {
    expect(got('Big ideas', 'The carbon cycle', 'The Krebs cycle')).toEqual([null, null]);
    expect(got('Spreadsheets', 'Rows and columns', 'Sorting cells')).toEqual([null, null]);
    expect(got('How LLMs are made', 'Fine-tuning', 'Training on text')).toEqual(['neural-net-shapes', null]);
    expect(got('Wellbeing', 'Work-life balance', 'A balanced diet')).toEqual([null, null]);
    expect(got('Algebra', 'Square roots', 'Squaring a number')).toEqual([null, null]);
    expect(got('The web', 'Cloud computing', 'Leaf nodes in the DOM')).toEqual([null, null]);
    expect(got('Climate', 'The greenhouse effect')).toEqual([null]);
    expect(got('Agile', 'Sprint planning', 'The waterfall model')).toEqual([null, null]);
  });
});
