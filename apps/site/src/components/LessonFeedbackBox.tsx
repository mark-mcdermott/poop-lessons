import type { LessonFeedback, LessonFeedbackRequest } from '@pooplessons/lessons';
import { useState } from 'react';
import { api, said } from '../client/api';

const MARKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

function Thumb({ down }: { down?: boolean }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={down ? { rotate: '180deg' } : undefined}>
      <path d="M7 10v12" />
      <path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z" />
    </svg>
  );
}

/**
 * Asked at the end of a lesson: was it any good? A thumb either way, and
 * then room for a word on why. Whoever runs the site also marks it out of
 * ten. Each press is kept as it is made, so nothing is lost by walking away.
 */
export function LessonFeedbackBox({ lessonId, before, admin }: { lessonId: string; before: LessonFeedback | null; admin: boolean }) {
  const [kept, setKept] = useState<LessonFeedback>(before ?? { helpful: null, rating: null, comment: null });
  const [comment, setComment] = useState(before?.comment ?? '');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function keep(change: LessonFeedbackRequest) {
    setBusy(true);
    setError(null);
    try {
      const { feedback } = await api.post<{ feedback: LessonFeedback }>(`/api/lessons/${lessonId}/feedback`, change);
      setKept(feedback);
      if (change.comment !== undefined) setSent(true);
    } catch (thrown) {
      setError(said(thrown));
    } finally {
      setBusy(false);
    }
  }

  const answered = kept.helpful !== null || kept.rating !== null;

  return (
    <div className="lesson-feedback stack" style={{ '--gap': '0.8rem' } as React.CSSProperties}>
      <div className="thumbs">
        <strong>Was this lesson helpful and fun?</strong>
        <span>
          <button type="button" aria-label="Yes, it was" aria-pressed={kept.helpful === true} disabled={busy} onClick={() => void keep({ helpful: true })}>
            <Thumb />
          </button>
          <button type="button" aria-label="No, not really" aria-pressed={kept.helpful === false} disabled={busy} onClick={() => void keep({ helpful: false })}>
            <Thumb down />
          </button>
        </span>
      </div>

      {admin && (
        <div className="marks">
          <span className="note">Your mark out of ten. Only you are asked this.</span>
          <div role="group" aria-label="Your mark out of ten">
            {MARKS.map((mark) => (
              <button key={mark} type="button" aria-pressed={kept.rating === mark} disabled={busy} onClick={() => void keep({ rating: mark })}>
                {mark}
              </button>
            ))}
          </div>
        </div>
      )}

      {(answered || admin) && (
        <form
          className="stack"
          style={{ '--gap': '0.6rem' } as React.CSSProperties}
          onSubmit={(event) => {
            event.preventDefault();
            void keep({ comment: comment.trim() });
          }}
        >
          <label className="field">
            <span className="note" style={{ fontWeight: 400 }}>
              {kept.helpful === false ? 'What was off? You do not have to say.' : 'Anything you would change? You do not have to say.'}
            </span>
            <textarea
              value={comment}
              maxLength={2000}
              onChange={(event) => {
                setComment(event.target.value);
                setSent(false);
              }}
            />
          </label>
          <div className="send-row">
            <button className="button quiet" type="submit" disabled={busy || sent || comment.trim() === (kept.comment ?? '')}>
              {sent ? 'Sent, thank you' : 'Send'}
            </button>
          </div>
        </form>
      )}
      {answered && !admin && !sent && <p className="note">Thank you. That is kept.</p>}
      {error && (
        <p className="said" data-tone="bad" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
