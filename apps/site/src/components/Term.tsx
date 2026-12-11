import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import type { CourseView } from '@pooplessons/lessons';
import { api, said } from '../client/api';
import { forgetKept, freshen } from '../client/kept';
import { wantsQuiz } from '../client/quiz';
import { timeZoneHere, useMe } from '../client/useMe';

/** How wide the card is where there is room for it. */
const CARD_WIDTH = 352;

/**
 * A term a lesson uses but does not teach, which can be touched. Touching it
 * shows a line on what it is, carried in the lesson's own text, with two ways
 * on: keep it as a topic for another day, or look it up. So a sentence can
 * use the right name without stopping to explain it, and a reader who meets
 * something they have always meant to learn can put it by without leaving
 * the lesson.
 *
 * The look-up is a search of Wikipedia for the term's name, never an
 * address: a lesson's writer cannot know that a page is there.
 */
export function Term({ means, name, children }: { means: string; name: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [where, setWhere] = useState<{ top: number; left: number; width: number } | null>(null);
  const word = useRef<HTMLButtonElement>(null);
  const card = useRef<HTMLSpanElement>(null);
  const id = useId();

  // The card sits under the term, as wide as there is room for, and never off the side of what it is in.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const within = card.current?.offsetParent?.getBoundingClientRect();
      const at = word.current?.getBoundingClientRect();
      if (!within || !at) return;
      const width = Math.min(CARD_WIDTH, within.width);
      setWhere({ top: at.bottom - within.top + 8, left: Math.max(0, Math.min(at.left - within.left, within.width - width)), width });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [open]);

  // A press anywhere else, or Escape, puts it away.
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (card.current?.contains(event.target as Node) || word.current?.contains(event.target as Node)) return;
      setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      word.current?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  return (
    <span className="term">
      <button type="button" className="term-word" ref={word} aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
        {children}
      </button>
      {open && (
        <span className="term-card" id={id} ref={card} role="group" aria-label={name} style={where ? { top: where.top, left: where.left, width: where.width } : { visibility: 'hidden' }}>
          <TermWays name={name} means={means} />
        </span>
      )}
    </span>
  );
}

/**
 * What a card about some words of a lesson holds: what they are called, what they mean, and the ways on from
 * there. It is the same whether the lesson's writer marked the words as a term or the reader marked them and
 * asked: a short lesson on them and straight back, a whole course on them, keeping them for another day, or
 * looking them up elsewhere.
 */
export function TermWays({ name, means }: { name: string; means: string }) {
  const { me } = useMe();
  const [kept, setKept] = useState<'no' | 'keeping' | 'yes'>('no');
  const [trouble, setTrouble] = useState<string | null>(null);
  const [leaving, setLeaving] = useState<'detour' | 'course' | null>(null);
  // A detour is offered from a lesson, about something in that lesson, and not from inside another detour: one aside
  // at a time, so the way back is always to the lesson that was being read.
  const asked = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search);
  const lessonId = asked?.get('lesson') ?? null;
  const mayDetour = lessonId !== null && !asked?.has('back');
  // Somebody with as many courses under way as their plan allows cannot start another. They are told so here,
  // before they press, with what would let them: it is kinder than a refusal after.
  const full = Boolean(me && me.courseLimit !== null && me.coursesUnderWay >= me.courseLimit);

  async function keep() {
    setKept('keeping');
    setTrouble(null);
    try {
      await api.post('/api/list', { topic: name, note: means });
      setKept('yes');
      // The dashboard shows the list: have it ready with this on it.
      freshen('/api/list');
    } catch (thrown) {
      setKept('no');
      setTrouble(said(thrown));
    }
  }

  /** One short lesson on this, now: it is begun, and the page goes to it with the way back in its address. */
  async function detour() {
    if (!lessonId) return;
    setLeaving('detour');
    setTrouble(null);
    try {
      const { lessonId: to } = await api.post<{ lessonId: string }>(`/api/lessons/${lessonId}/detour`, { term: name });
      window.location.assign(`/learn/?lesson=${to}&back=${lessonId}`);
    } catch (thrown) {
      setLeaving(null);
      setTrouble(said(thrown));
    }
  }

  /** A whole course on this, begun now and pitched as this reader's courses usually are. The lesson being read keeps its place. */
  async function course() {
    setLeaving('course');
    setTrouble(null);
    try {
      const { course: made } = await api.post<{ course: CourseView }>('/api/courses', { topic: name, difficulty: me?.knows ?? 'beginner', quiz: wantsQuiz(), timeZone: timeZoneHere() ?? undefined });
      forgetKept();
      window.location.assign(made.nextLessonId ? `/learn/?lesson=${made.nextLessonId}` : `/course/?id=${made.id}`);
    } catch (thrown) {
      setLeaving(null);
      setTrouble(said(thrown));
    }
  }

  return (
    <>
      <b>{name}</b>
      <span className="term-means">{means}</span>
      <span className="term-detour">
        {mayDetour && (
          <span className="term-way">
            <button type="button" className="term-keep" onClick={detour} disabled={leaving !== null}>
              {leaving === 'detour' ? 'One moment' : 'Quick lesson on this'}
            </button>
            <span className="term-said">One short lesson, then straight back here.</span>
          </span>
        )}
        {me && (
          <span className="term-way">
            <button type="button" className={mayDetour ? 'term-keep quiet' : 'term-keep'} onClick={course} disabled={leaving !== null || full}>
              {leaving === 'course' ? 'One moment' : 'Start a course on this'}
            </button>
            <span className="term-said">
              {full ? (
                me.guest ? (
                  <>
                    You have as many courses going as you can without an account. <a href="/login/">Make a free one</a> for more, or save this for later.
                  </>
                ) : (
                  <>
                    You have {me.courseLimit} courses going, which is as many as a free account has at once. {me.billingOpen ? <a href="/pricing/">Pro has no limit</a> : 'Finish or remove one'}, or save this for later.
                  </>
                )
              ) : me.tier === 'pro' || !me.billingOpen ? (
                'A whole course of its own. This lesson keeps its place.'
              ) : (
                <>
                  A whole course of its own. This lesson keeps its place. <a href="/pricing/">On Pro</a> you can have as many going as you like.
                </>
              )}
            </span>
          </span>
        )}
      </span>
      <span className="term-ways">
        <button type="button" className="term-keep quiet" onClick={keep} disabled={kept !== 'no'}>
          {kept === 'yes' ? 'On your list ✓' : 'Save for later'}
        </button>
        <a href={`https://en.wikipedia.org/wiki/Special:Search?search=${encodeURIComponent(name)}`} target="_blank" rel="noopener noreferrer">
          Wikipedia<span aria-hidden="true"> ↗</span>
        </a>
      </span>
      {kept === 'yes' && <span className="term-said">It is on your dashboard, ready to start a course on whenever you like.</span>}
      {trouble && <span className="term-said">{trouble}</span>}
    </>
  );
}
