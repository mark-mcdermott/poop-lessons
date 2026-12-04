import { describe, expect, it } from 'vitest';
import { writerOn, writingJob } from '../src/server/writer';

const lesson = JSON.stringify({
  title: 'One',
  estMinutes: 3,
  takeaway: 'One thing.',
  segments: [
    { title: 'Why', type: 'hook', body: 'A puzzle.', questions: [] },
    { title: 'Check', type: 'check', body: '', questions: [{ type: 'short_answer', prompt: 'Why?', expectedAnswer: 'Because.' }] },
  ],
});
const request = { course: 'Any', difficulty: 'beginner' as const, outline: [{ title: 'One', aim: 'One.' }], position: 0, taught: [] };

describe('asking a model for a lesson', () => {
  it('holds the first try to the shape of a lesson, and asks the plain way if that fails', async () => {
    const asked: { jsonSchema?: object }[] = [];
    const replies = ['{"title": "One", "segments": [ broken', lesson];
    const writer = writerOn({
      complete: async (completion) => {
        asked.push(completion);
        return replies[asked.length - 1]!;
      },
    });
    expect((await writer.lesson(request)).title).toBe('One');
    expect(asked.map((completion) => Boolean(completion.jsonSchema))).toEqual([true, false]);
  });

  it('says how both tries went when neither gives a lesson', async () => {
    const writer = writerOn({ complete: async () => Promise.reject(new Error('Anthropic answered 529.')) });
    await expect(writer.lesson(request)).rejects.toThrow('Try 1: Anthropic answered 529. Try 2: Anthropic answered 529.');
  });
});

describe('which model writes for an account', () => {
  it('is the everyday one for the free plan, however the lessons are written', () => {
    expect(writingJob('free')).toBe('lesson');
    expect(writingJob('free', 'quick')).toBe('lesson');
    expect(writingJob('free', 'fuller')).toBe('lesson');
    expect(writingJob('free', 'deep')).toBe('lesson');
  });

  it('is a stronger one for Pro, and the strongest for a chapter of a textbook', () => {
    expect(writingJob('pro')).toBe('pro');
    expect(writingJob('pro', 'quick')).toBe('pro');
    expect(writingJob('pro', 'fuller')).toBe('pro');
    expect(writingJob('pro', 'deep')).toBe('textbook');
  });
});
