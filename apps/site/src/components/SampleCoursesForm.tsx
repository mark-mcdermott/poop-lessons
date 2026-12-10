import { DEPTH_LABEL, DIFFICULTY_LABEL, sampleFileSchema, type Depth, type Difficulty } from '@pooplessons/lessons';
import { useState } from 'react';
import { api, said } from '../client/api';
import { forgetKept } from '../client/kept';

interface Loaded {
  name: string;
  title: string;
  written: number;
  lessons: number;
  firstLessonId: string | null;
}

interface Imported {
  id: string;
  title: string;
  written: number;
  lessons: number;
  firstLessonId: string | null;
}

/**
 * Loads the courses in a courses.json from `pnpm sample:course` into this account, so they can be taken on the
 * site like any other. Each course is sent by itself, so one that will not load does not stop the rest.
 */
export function SampleCoursesForm() {
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState<Loaded[]>([]);
  const [problems, setProblems] = useState<string[]>([]);

  async function load(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setLoaded([]);
    setProblems([]);
    try {
      const read = sampleFileSchema.safeParse(JSON.parse(await file.text()));
      if (!read.success) throw new Error('That file is not a courses.json from pnpm sample:course.');
      for (const course of read.data.courses) {
        const name = `${DIFFICULTY_LABEL[course.difficulty as Difficulty] ?? course.difficulty}, ${DEPTH_LABEL[course.depth as Depth] ?? course.depth}`;
        if (!course.outline) {
          setProblems((before) => [...before, `${name}: it has no plan, so there is nothing to load.`]);
          continue;
        }
        try {
          const made = await api.post<Imported>('/api/admin/sample-course', { topic: read.data.topic, course });
          setLoaded((before) => [...before, { name, title: made.title, written: made.written, lessons: made.lessons, firstLessonId: made.firstLessonId }]);
        } catch (thrown) {
          setProblems((before) => [...before, `${name}: ${said(thrown)}`]);
        }
      }
      // The lists of courses kept in the browser do not know about these yet.
      forgetKept();
    } catch (thrown) {
      setProblems([thrown instanceof SyntaxError ? 'That file is not JSON.' : said(thrown)]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack" style={{ '--gap': '0.75rem' } as React.CSSProperties}>
      <label className="field">
        <span>courses.json from a sample</span>
        <input type="file" accept="application/json,.json" disabled={busy} onChange={(event) => load(event.target.files?.[0])} />
      </label>
      {busy && <p role="status">Loading them, one course at a time.</p>}
      {loaded.length > 0 && (
        <ul>
          {loaded.map((course) => (
            <li key={`${course.name}${course.firstLessonId}`}>
              <a href={course.firstLessonId ? `/learn/?lesson=${course.firstLessonId}` : '/courses/'} style={{ textDecoration: 'underline' }}>{course.title}</a>
              <span className="note">
                {' '}
                {course.name}. {course.written} of {course.lessons} lessons written.
              </span>
            </li>
          ))}
        </ul>
      )}
      {problems.map((problem) => (
        <p key={problem} className="said" data-tone="bad" role="alert">
          {problem}
        </p>
      ))}
    </div>
  );
}
