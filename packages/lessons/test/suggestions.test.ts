import { describe, expect, it } from 'vitest';
import {
  basisOf,
  buildSuggestionsPrompt,
  interestIn,
  mixSuggestions,
  parseSuggestions,
  pickWildcards,
  STARTER_TOPICS,
  SUGGESTED,
  WILD,
  WILDCARD_TOPICS,
  type Studied,
} from '../src/suggestions';

const course = (title: string, lessonsCompleted: number, lessonsTotal = 6): Studied => ({ topic: title.toLowerCase(), title, lessonsCompleted, lessonsTotal });

describe('how much a course counts for', () => {
  it('is most for one finished, least for one left at once, and in between by how far it got', () => {
    expect(interestIn(course('Jazz theory', 6))).toBe(3);
    expect(interestIn(course('Jazz theory', 0))).toBe(0.5);
    expect(interestIn(course('Jazz theory', 3))).toBe(1.5);
    expect(interestIn(course('Jazz theory', 5))).toBeGreaterThan(interestIn(course('Jazz theory', 1)));
    expect(interestIn(course('Jazz theory', 5))).toBeLessThan(3);
  });
});

describe('the prompt for what to learn next', () => {
  it('lists what was studied with what counts most first', () => {
    const prompt = buildSuggestionsPrompt([course('Knitting', 0), course('Jazz theory', 6), course('Sound design', 3)]);
    expect(prompt.indexOf('Jazz theory')).toBeLessThan(prompt.indexOf('Sound design'));
    expect(prompt.indexOf('Sound design')).toBeLessThan(prompt.indexOf('Knitting'));
    expect(prompt).toContain('Jazz theory (asked for as "jazz theory"): 3');
    expect(prompt).toContain('Knitting (asked for as "knitting"): 0.5');
  });
});

describe('what a model suggested', () => {
  const studied = [course('Jazz theory', 6), { topic: 'how do synths work', title: 'Sound design', lessonsCompleted: 2, lessonsTotal: 6 }];

  it('is kept in its order, without what was studied already or said twice', () => {
    const kept = parseSuggestions({ topics: ['Chord substitutions', 'Jazz Theory', 'The jazz theory.', 'Subtractive synthesis', 'chord substitutions', 'How do synths work?', 'Bebop history'] }, studied);
    expect(kept).toEqual(['Chord substitutions', 'Subtractive synthesis', 'Bebop history']);
  });

  it('drops a name too long to be one, and refuses a reply of another shape', () => {
    expect(parseSuggestions({ topics: ['An extremely long suggestion that is really a sentence about something', 'Ok', 'Modal jazz'] }, studied)).toEqual(['Modal jazz']);
    expect(() => parseSuggestions({ ideas: [] }, studied)).toThrow();
  });
});

describe('topics from nowhere near', () => {
  it('are the same for the same seed and different for another', () => {
    const today = pickWildcards(2, 'u1:2026-12-04', []);
    expect(pickWildcards(2, 'u1:2026-12-04', [])).toEqual(today);
    expect(today).toHaveLength(2);
    const days = new Set(Array.from({ length: 20 }, (_, day) => pickWildcards(2, `u1:day-${day}`, []).join('|')));
    expect(days.size).toBeGreaterThan(10);
  });

  it('never include what is taken already', () => {
    const taken = WILDCARD_TOPICS.slice(0, WILDCARD_TOPICS.length - 2);
    expect(pickWildcards(5, 'seed', taken).sort()).toEqual([...WILDCARD_TOPICS.slice(-2)].sort());
  });

  it('are each a short name that could go on a button', () => {
    for (const topic of WILDCARD_TOPICS) expect(topic.length).toBeLessThanOrEqual(30);
    expect(new Set(WILDCARD_TOPICS).size).toBe(WILDCARD_TOPICS.length);
  });
});

describe('what is offered', () => {
  const studied = [course('Jazz theory', 6), course('Sound design', 3)];
  const related = ['Chord substitutions', 'Modal jazz', 'Subtractive synthesis', 'Bebop history', 'Ear training', 'FM synthesis'];

  it('is six: four that follow from what was studied, and two from nowhere near, third and last', () => {
    const offered = mixSuggestions(related, studied, 'seed');
    expect(offered).toHaveLength(SUGGESTED);
    expect(offered.map((one) => one.kind)).toEqual(['related', 'related', 'wildcard', 'related', 'related', 'wildcard']);
    expect(offered.filter((one) => one.kind === 'related').map((one) => one.topic)).toEqual(related.slice(0, SUGGESTED - WILD));
    expect(new Set(offered.map((one) => one.topic)).size).toBe(SUGGESTED);
  });

  it('is made up from nowhere near when a model had too little to say', () => {
    expect(mixSuggestions(['Modal jazz'], studied, 'seed').map((one) => one.kind)).toEqual(['related', 'wildcard', 'wildcard', 'wildcard', 'wildcard', 'wildcard']);
    expect(mixSuggestions([], studied, 'seed')).toHaveLength(SUGGESTED);
  });

  it('never offers what was studied, even from nowhere near', () => {
    const offered = mixSuggestions([], [course('How memory works', 6), course('Why we dream', 1)], 'seed');
    for (let day = 0; day < 40; day += 1) {
      const topics = mixSuggestions([], [course('How memory works', 6), course('Why we dream', 1)], `day-${day}`).map((one) => one.topic);
      expect(topics).not.toContain('How memory works');
      expect(topics).not.toContain('Why we dream');
    }
    expect(offered).toHaveLength(SUGGESTED);
  });

  it("is the front page's six for somebody who has studied nothing", () => {
    expect(mixSuggestions([], [], 'seed').map((one) => one.topic)).toEqual([...STARTER_TOPICS]);
  });
});

describe('what says a model should be asked again', () => {
  it('changes when a course is started, finished or removed, and not for a lesson part way', () => {
    const before = basisOf([course('Jazz theory', 6), course('Sound design', 2)]);
    expect(basisOf([course('Sound design', 3), course('Jazz theory', 6)])).toBe(before);
    expect(basisOf([course('Jazz theory', 6), course('Sound design', 6)])).not.toBe(before);
    expect(basisOf([course('Jazz theory', 6), course('Sound design', 2), course('Knitting', 0)])).not.toBe(before);
    expect(basisOf([course('Jazz theory', 6)])).not.toBe(before);
  });
});

describe('the prompt for what follows a course', () => {
  it('names the course and its lessons, and what else has been studied, without the course among those', async () => {
    const { buildFollowUpsPrompt } = await import('../src/suggestions');
    const prompt = buildFollowUpsPrompt({ topic: 'jazz theory', title: 'Jazz theory', lessons: ['Scales', 'Chords', 'The ii-V-I'] }, [course('Jazz theory', 6), course('Sound design', 3)]);
    expect(prompt).toContain('The course they just finished: Jazz theory (asked for as "jazz theory")');
    expect(prompt).toContain('1. Scales\n2. Chords\n3. The ii-V-I');
    expect(prompt).toContain('- Sound design');
    expect(prompt).not.toContain('- Jazz theory');
  });

  it('says nothing of other courses when there are none', async () => {
    const { buildFollowUpsPrompt } = await import('../src/suggestions');
    expect(buildFollowUpsPrompt({ topic: 'jazz', title: 'Jazz theory', lessons: ['Scales'] }, [course('Jazz theory', 6)])).not.toContain('must not be suggested again');
  });
});
