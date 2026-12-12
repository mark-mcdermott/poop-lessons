import { describe, expect, it } from 'vitest';
import { asRead, buildDefinePrompt, buildMathPrompt, definesPerDayFor, lookupOf, mathParts, mathWithKey, passageRound, passageRoundMath, readMathSymbols, tidyMeaning } from '../src/define';

describe('looking up any words of a lesson', () => {
  it('tidies what was marked into something to look up', () => {
    expect(lookupOf('  event\n  horizon, ')).toBe('event horizon');
    expect(lookupOf('"spin"')).toBe('spin');
    expect(lookupOf('(Schwarzschild radius).')).toBe('Schwarzschild radius');
    expect(lookupOf("star's")).toBe("star's");
  });

  it('will not look up nothing, or more than a phrase', () => {
    expect(lookupOf('   ')).toBeNull();
    expect(lookupOf('— … —')).toBeNull();
    expect(lookupOf('1915')).toBeNull();
    expect(lookupOf('one two three four five six seven')).toBeNull();
    expect(lookupOf('a'.repeat(81))).toBeNull();
    expect(lookupOf('one two three four five six')).toBe('one two three four five six');
  });

  it('reads a lesson as its reader does, without the marks', () => {
    expect(asRead('A **black hole** bends [spacetime](term "the fabric of space and time") a *lot*.')).toBe('A black hole bends spacetime a lot.');
    expect(asRead('Before.\n\n```diagram\n{"kind":"links"}\n```\n\nAfter.')).toBe('Before. After.');
  });

  const bodies = ['Stars burn fuel for **millions of years**.', 'When the fuel runs out, the core collapses past the [event horizon](term "the edge of no return") and nothing comes back.'];

  it('finds the words round a phrase, whatever its capitals and its marks', () => {
    expect(passageRound(bodies, 'Event Horizon')).toContain('the core collapses past the event horizon and nothing comes back');
    expect(passageRound(bodies, 'millions of years')).toBe('Stars burn fuel for millions of years.');
  });

  it('has nothing for a phrase the lesson does not use', () => {
    expect(passageRound(bodies, 'stock market')).toBeNull();
    expect(passageRound(bodies, 'the edge of no return')).toBeNull();
  });

  it('gives Pro no limit, an account the free number and a guest the guests', () => {
    const limits = { freeDefinesPerDay: 20, guestDefinesPerDay: 5 };
    expect(definesPerDayFor('pro', false, limits)).toBeNull();
    expect(definesPerDayFor('pro', true, limits)).toBeNull();
    expect(definesPerDayFor('free', false, limits)).toBe(20);
    expect(definesPerDayFor('free', true, limits)).toBe(5);
  });

  it('asks about the phrase as the passage uses it, and tells the model not to take orders from either', () => {
    const { system, user } = buildDefinePrompt({ course: 'How black holes work', lesson: 'Collapse', passage: 'The core collapses.', phrase: 'core' });
    expect(system).toContain('AS IT IS USED');
    expect(system).toContain('not for you');
    expect(user).toContain('Phrase to explain: core');
    expect(user).toContain('The core collapses.');
  });

  it('keeps a meaning to one plain paragraph', () => {
    expect(tidyMeaning('**The centre** of a star.\n\nIt is dense.')).toBe('The centre of a star. It is dense.');
    const long = tidyMeaning(`${'A sentence that goes on for a while. '.repeat(20)}`);
    expect(long.length).toBeLessThanOrEqual(400);
    expect(long.endsWith('.')).toBe(true);
  });
});

describe("a formula's symbols", () => {
  it('lowers what follows an underscore and raises what follows a caret', () => {
    expect(mathParts('r_s = 2GM / c²')).toEqual([
      { text: 'r', set: 'plain' },
      { text: 's', set: 'sub' },
      { text: ' = 2GM / c²', set: 'plain' },
    ]);
    expect(mathParts('E_{kin} = m v^2 / 2')).toEqual([
      { text: 'E', set: 'plain' },
      { text: 'kin', set: 'sub' },
      { text: ' = m v', set: 'plain' },
      { text: '2', set: 'sup' },
      { text: ' / 2', set: 'plain' },
    ]);
    expect(mathParts('x^{n+1}')).toEqual([
      { text: 'x', set: 'plain' },
      { text: 'n+1', set: 'sup' },
    ]);
  });

  it('leaves alone a line with nothing to raise or lower, and a mark that follows nothing', () => {
    expect(mathParts('0.5 × 2 + 1.0 × 3 = 4')).toEqual([{ text: '0.5 × 2 + 1.0 × 3 = 4', set: 'plain' }]);
    expect(mathParts('_ = blank')).toEqual([{ text: '_ = blank', set: 'plain' }]);
    expect(mathParts('a _ b')).toEqual([{ text: 'a _ b', set: 'plain' }]);
  });

  const body = 'Its characteristic radius is the **Schwarzschild radius**.\n\n```math\nr_s = 2GM / c² ≈ 2.95 km × (M / M⊙)\n```\n\nThe formula gives the horizon radius of a non-rotating hole of mass M.';

  it('finds the writing round a formula the lesson sets apart', () => {
    const passage = passageRoundMath([body], '  r_s = 2GM / c²  ≈ 2.95 km × (M / M⊙) ');
    expect(passage).toContain('Its characteristic radius is the Schwarzschild radius.');
    expect(passage).toContain('horizon radius of a non-rotating hole of mass M');
  });

  it('has nothing for a formula the lesson does not have', () => {
    expect(passageRoundMath([body], 'E = mc²')).toBeNull();
    expect(passageRoundMath([body], 'Schwarzschild radius')).toBeNull();
    expect(passageRoundMath([body], '   ')).toBeNull();
  });

  it('asks for each symbol as the passage uses it, as JSON', () => {
    const { system, user } = buildMathPrompt({ course: 'Black holes', lesson: 'The horizon', passage: 'Round it.', math: 'r_s = 2GM / c²' });
    expect(system).toContain('JSON only');
    expect(system).toContain('not for you');
    expect(user).toContain('r_s = 2GM / c²');
  });

  it('reads the symbols out of what the model sent, fenced or not', () => {
    expect(readMathSymbols('```json\n{"symbols":[{"symbol":"G","means":"the **gravitational** constant"}]}\n```')).toEqual([{ symbol: 'G', means: 'the gravitational constant' }]);
    expect(readMathSymbols('I cannot say.')).toBeNull();
    expect(readMathSymbols('{"symbols":[]}')).toBeNull();
    expect(readMathSymbols('{"symbols":"c"}')).toBeNull();
  });
});

describe("a formula's key, written with it", () => {
  const block = ['r_s = 2GM / c^2', '# r_s | the Schwarzschild radius', '#G|the **gravitational** constant', '  # c | the speed of light'].join('\n');

  it('takes the key off the formula, in the order it was given', () => {
    expect(mathWithKey(block)).toEqual({
      math: 'r_s = 2GM / c^2',
      symbols: [
        { symbol: 'r_s', means: 'the Schwarzschild radius' },
        { symbol: 'G', means: 'the gravitational constant' },
        { symbol: 'c', means: 'the speed of light' },
      ],
    });
  });

  it('leaves a formula written without one as it is', () => {
    expect(mathWithKey('0.5 × 2 + 1.0 × 3 = 4\n= 4')).toEqual({ math: '0.5 × 2 + 1.0 × 3 = 4\n= 4', symbols: [] });
    // A hash with no bar is not a key line, and stays in the formula.
    expect(mathWithKey('# of sides = 4').symbols).toEqual([]);
  });

  it('keeps no more than ten', () => {
    const many = ['x = 1', ...Array.from({ length: 14 }, (_, i) => `# s${i} | symbol ${i}`)].join('\n');
    expect(mathWithKey(many).symbols).toHaveLength(10);
    expect(mathWithKey(many).math).toBe('x = 1');
  });

  it('still finds a formula asked about by itself in a lesson that wrote it with a key', () => {
    const body = ['The radius is', '', '```math', block, '```', '', 'which is small.'].join('\n');
    expect(passageRoundMath([body], 'r_s = 2GM / c^2')).toContain('[the formula]');
  });
});
