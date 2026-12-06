import { describe, expect, it } from 'vitest';
import { pickStarters, STARTERS } from '../src/starters';

const all = STARTERS.flatMap((kind) => kind.topics.map(([topic]) => topic));
const kindOf = (topic: string) => STARTERS.find((kind) => kind.topics.some(([its]) => its === topic))!;

describe('topics to try', () => {
  it('are three hundred, each once, each short enough for one line of a pill', () => {
    expect(all).toHaveLength(300);
    expect(new Set(all.map((topic) => topic.toLowerCase())).size).toBe(300);
    for (const topic of all) expect(topic.length, topic).toBeLessThanOrEqual(25);
  });

  it('each have a picture of their own, the same wherever a topic is drawn', () => {
    for (const kind of STARTERS) for (const [topic, icon] of kind.topics) expect(icon, topic).toMatch(/^[a-zA-Z0-9]+$/);
    for (const { topic, icon } of pickStarters(6)) expect(kindOf(topic).topics.find(([its]) => its === topic)![1]).toBe(icon);
  });

  it('are shown six at a time, of six different subjects', () => {
    for (let turn = 0; turn < 200; turn++) {
      const six = pickStarters();
      expect(six).toHaveLength(6);
      expect(new Set(six.map(({ topic }) => kindOf(topic).family)).size).toBe(6);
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
