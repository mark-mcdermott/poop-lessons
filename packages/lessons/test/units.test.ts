import { describe, expect, it } from 'vitest';
import { buildLessonPrompt, buildOutlinePrompt } from '../src/generation';
import { unitsFor } from '../src/units';

describe('the units a reader gets', () => {
  it('are the American kind in a zone of the United States', () => {
    for (const zone of ['America/Chicago', 'America/New_York', 'America/Los_Angeles', 'America/Phoenix', 'Pacific/Honolulu', 'America/Anchorage', 'America/Indiana/Knox', 'America/Kentucky/Louisville', 'US/Central']) {
      expect(unitsFor(zone), zone).toBe('us');
    }
  });

  it('are metric anywhere else, the rest of the Americas included', () => {
    for (const zone of ['Europe/London', 'America/Toronto', 'America/Mexico_City', 'America/Sao_Paulo', 'Asia/Tokyo', 'Australia/Sydney', 'UTC']) {
      expect(unitsFor(zone), zone).toBe('metric');
    }
  });

  it('are the American kind when nobody has said where they are, as the spelling is', () => {
    expect(unitsFor(null)).toBe('us');
    expect(unitsFor(undefined)).toBe('us');
  });
});

describe('what the writer is told about units', () => {
  const outline = [{ title: 'One', aim: 'Explain one.' }];
  const lesson = (units?: 'us' | 'metric') => buildLessonPrompt({ course: 'Earthquakes', difficulty: 'beginner', outline, position: 0, taught: [], units });

  it('is miles and feet for a reader in the United States, with no metric in brackets', () => {
    expect(lesson('us')).toContain('US customary units (miles, feet');
    expect(lesson('us')).toContain('no metric figure in parentheses');
    expect(buildOutlinePrompt({ topic: 'Earthquakes', difficulty: 'beginner', units: 'us' })).toContain('US customary units');
  });

  it('is metric for everybody else', () => {
    expect(lesson('metric')).toContain('metric units (kilometers, meters');
    expect(lesson('metric')).not.toContain('US customary units (miles');
  });

  it('is nothing when the units are not known to whoever asks', () => {
    expect(lesson()).not.toContain('Units:');
  });
});
