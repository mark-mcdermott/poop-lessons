import { DEFAULT_DEPTH, DEPTH_LABEL, DEPTH_MEANS, DEPTHS, DIFFICULTIES, DIFFICULTY_LABEL, type CourseView, type Depth, type Difficulty, type LessonView } from '@pooplessons/lessons';
import { useEffect, useRef, useState } from 'react';
import { api, said } from '../client/api';
import { forgetKept } from '../client/kept';
import { writtenFor } from '../client/written';
import { LEVEL_MEANS, Pick } from './StartCourse';
import { tidyTopic, TopicBox } from './TopicBox';

/**
 * A quiet line on a course's first lesson saying how the course was written,
 * with a way to change it. A course is started with nothing asked, so this is
 * where its reader says they wanted it another way. Changing it plans the
 * course again from the start, which is why it is only offered while nothing
 * in the course is finished.
 */
export function WrittenLine({ lesson }: { lesson: LessonView }) {
  const was = lesson.written;
  const [open, setOpen] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>(was?.difficulty ?? 'beginner');
  const [depth, setDepth] = useState<Depth>(was?.depth ?? DEFAULT_DEPTH);
  const [topic, setTopic] = useState(was?.topic ?? '');
  const topicBox = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const box = dialog.current;
    if (!box) return;
    if (open && !box.open) box.showModal();
    if (!open && box.open) box.close();
  }, [open]);

  if (!was) return null;
  const asked = tidyTopic(topic);
  // Nothing to do until something differs. A topic too short to be one cannot be sent.
  const same = (difficulty === was.difficulty && depth === was.depth && asked === was.topic) || asked.length < 2;

  async function again() {
    setBusy(true);
    setError(null);
    try {
      const { course } = await api.post<{ course: CourseView }>(`/api/courses/${lesson.courseId}/restart`, { difficulty, depth, ...(asked !== was?.topic ? { topic: asked } : {}) });
      // The course this browser remembers is gone, and a new one stands in its place.
      forgetKept();
      window.location.assign(`/learn/?lesson=${course.nextLessonId}`);
    } catch (thrown) {
      setError(said(thrown));
      setBusy(false);
    }
  }

  return (
    <>
      <p className="note written-line">
        {writtenFor(was.difficulty, was.depth)}{' '}
        <button type="button" className="textlink" onClick={() => setOpen(true)}>
          Change
        </button>
      </p>
      <dialog className="ask" ref={dialog} aria-label="Change this course" onCancel={(event) => busy && event.preventDefault()} onClose={() => !busy && setOpen(false)}>
        {!busy && (
          <button type="button" className="ask-shut" aria-label="Close" onClick={() => setOpen(false)}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        )}
        <div className="stack" style={{ '--gap': '1.3rem' } as React.CSSProperties}>
          <h2 className="form-title">Change this course</h2>
          <label className="pick" style={{ display: 'grid', gap: '0.5rem' }}>
            <span className="legend">What you asked for</span>
            <TopicBox box={topicBox} value={topic} onChange={setTopic} label="What you asked for" disabled={busy} />
          </label>
          <Pick title="How much of this do you know already?" choices={DIFFICULTIES} label={DIFFICULTY_LABEL} means={LEVEL_MEANS} value={difficulty} busy={busy} onPick={setDifficulty} />
          <Pick title="How should the lessons read?" choices={DEPTHS} label={DEPTH_LABEL} means={DEPTH_MEANS} value={depth} busy={busy} onPick={setDepth} />
          {error && (
            <p className="said" data-tone="bad" role="alert">
              {error}
            </p>
          )}
          {busy ? (
            <p className="note" style={{ textAlign: 'center' }}>
              <i className="waiting" /> Planning your course again. The plan comes first, then your first lesson.
            </p>
          ) : (
            <>
              <button className="button sunny" type="button" disabled={same} onClick={() => void again()}>
                Start it again like this
              </button>
              <p className="note" style={{ margin: 0 }}>
                The course is planned again from the start, and this lesson is written again. To have every new course start this way, say so in{' '}
                <a href="/settings/">Settings</a>.
              </p>
            </>
          )}
        </div>
      </dialog>
    </>
  );
}
