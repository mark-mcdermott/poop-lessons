import { describe, expect, it } from 'vitest';
import { pickStarters, STARTER_ICONS, STARTERS } from '../src/starters';

const all = STARTERS.flatMap((kind) => kind.topics);

describe('topics to try', () => {
  it('are three hundred, each once, each short enough for one line of a pill', () => {
    expect(all).toHaveLength(300);
    expect(new Set(all.map((topic) => topic.toLowerCase())).size).toBe(300);
    for (const topic of all) expect(topic.length, topic).toBeLessThanOrEqual(25);
  });

  it('have a picture for every kind, and a kind for every picture', () => {
    expect(STARTERS.map((kind) => kind.icon).sort()).toEqual([...STARTER_ICONS].sort());
  });

  it('are shown six at a time, of six different subjects', () => {
    for (let turn = 0; turn < 200; turn++) {
      const six = pickStarters();
      expect(six).toHaveLength(6);
      const families = six.map(({ icon }) => STARTERS.find((kind) => kind.icon === icon)!.family);
      expect(new Set(families).size).toBe(6);
      for (const { topic, icon } of six) expect(STARTERS.find((kind) => kind.icon === icon)!.topics).toContain(topic);
    }
  });

  it('shows new ones to somebody who loads the page again', () => {
    for (let turn = 0; turn < 200; turn++) {
      const first = pickStarters().map(({ topic }) => topic);
      const second = pickStarters(6, first).map(({ topic }) => topic);
      expect(second.filter((topic) => first.includes(topic))).toEqual([]);
    }
  });

  it('draws by the chance it is given', () => {
    const fixed = () => 0;
    expect(pickStarters(6, [], fixed)).toEqual(pickStarters(6, [], fixed));
    expect(pickStarters(2, [], () => 0.999).length).toBe(2);
  });
});
