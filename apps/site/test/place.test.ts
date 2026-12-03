import { describe, expect, it } from 'vitest';
import { resumeAt } from '../src/client/place';

const read = { questions: [] };
const asked = (answered: boolean) => ({ questions: [{ answered: answered ? {} : null }] });
/** A lesson of these parts, with the place kept for it. */
const lesson = (place: number | null, ...segments: { questions: { answered: object | null }[] }[]) => ({ place, segments }) as unknown as Parameters<typeof resumeAt>[0];

describe('where a lesson opens', () => {
  it('is the top, the first time', () => {
    expect(resumeAt(lesson(null, read, asked(false), read, asked(false)))).toBe(0);
  });

  it('is the part the reader was on, even one with nothing to answer', () => {
    expect(resumeAt(lesson(2, read, asked(true), read, asked(false)))).toBe(2);
  });

  it('is never past a question still to be answered', () => {
    expect(resumeAt(lesson(3, read, asked(false), read, asked(false)))).toBe(1);
  });

  it('is the end, not the beginning, when everything has been answered', () => {
    expect(resumeAt(lesson(null, read, asked(true), read, asked(true), read))).toBe(4);
  });

  it('is the first unanswered question for a lesson begun before places were kept', () => {
    expect(resumeAt(lesson(null, read, asked(true), read, asked(false)))).toBe(3);
  });

  it('is the last part when the place kept is past the end of a lesson since rewritten', () => {
    expect(resumeAt(lesson(9, read, asked(true)))).toBe(1);
  });
});
