import { lookupOf, type Definition } from '@pooplessons/lessons';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api, said } from '../client/api';
import { TermWays } from './Term';

/** How wide the card is where there is room for it. */
const CARD_WIDTH = 352;

interface Marked {
  phrase: string;
  /** Where the marked words end, on the page and not on the screen, so the card stays by them as the page is moved. */
  top: number;
  left: number;
}

/** The words somebody has marked, if they are a word or short phrase of a lesson's writing and nothing else. */
function markedNow(): Marked | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const inProse = (node: Node | null) => (node instanceof Element ? node : node?.parentElement)?.closest('.prose') ?? null;
  const prose = inProse(selection.anchorNode);
  // Both ends in the same piece of writing, and not in a card that is already about some words.
  if (!prose || inProse(selection.focusNode) !== prose || prose.closest('.term-card')) return null;
  const phrase = lookupOf(selection.toString());
  if (!phrase) return null;
  const box = selection.getRangeAt(0).getBoundingClientRect();
  if (box.width === 0 && box.height === 0) return null;
  const width = Math.min(CARD_WIDTH, document.documentElement.clientWidth - 16);
  // A phone puts its own menu (Copy, Search and so on) by the marked words, often just under them, and it would lie over
  // the button. So on a screen worked by finger the button stands lower, clear of that menu and of the marker's handle.
  const gap = window.matchMedia('(pointer: coarse)').matches ? 62 : 8;
  return { phrase, top: box.bottom + window.scrollY + gap, left: Math.max(8, Math.min(box.left + window.scrollX, document.documentElement.clientWidth - width - 8)) };
}

/**
 * Lets a reader mark any word or short phrase of a lesson and ask what it means. A small button appears by the
 * marked words, and pressing it shows a card like a marked term's: the meaning as this lesson uses it, and the
 * same ways on. Marking is the same on a desk (drag, or press twice on a word) and on a phone (press and hold),
 * so there is nothing new to learn. The button sits under the words, clear of a phone's own bubble over them.
 */
export function Lookup({ lessonId }: { lessonId: string }) {
  const [marked, setMarked] = useState<Marked | null>(null);
  const [state, setState] = useState<'offered' | 'asking' | 'shown'>('offered');
  const [found, setFound] = useState<Definition | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  // Kept beside the state so the listeners below, which are set up once, see how things stand now.
  const now = useRef(state);
  now.current = state;

  useEffect(() => {
    let wait: number | undefined;
    const look = () => {
      window.clearTimeout(wait);
      // A moment for the marking to settle: it changes many times while a finger is dragged.
      wait = window.setTimeout(() => {
        // A card that is open stays until it is put away. Marking something in it, or elsewhere, does not swap it out.
        if (now.current !== 'offered') return;
        setMarked(markedNow());
        setTrouble(null);
      }, 250);
    };
    const away = (event: PointerEvent) => {
      if (box.current?.contains(event.target as Node)) return;
      if (now.current !== 'offered') {
        setState('offered');
        setFound(null);
        setMarked(null);
      }
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setState('offered');
      setFound(null);
      setMarked(null);
    };
    document.addEventListener('selectionchange', look);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      window.clearTimeout(wait);
      document.removeEventListener('selectionchange', look);
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, []);

  async function ask() {
    if (!marked) return;
    setState('asking');
    setTrouble(null);
    try {
      setFound(await api.post<Definition>(`/api/lessons/${lessonId}/define`, { text: marked.phrase }));
      setState('shown');
    } catch (thrown) {
      setState('offered');
      setTrouble(said(thrown));
    }
  }

  if (!marked || typeof document === 'undefined') return null;
  const width = Math.min(CARD_WIDTH, document.documentElement.clientWidth - 16);
  return createPortal(
    <div className="lookup" ref={box} style={{ top: marked.top, left: marked.left, maxWidth: width }}>
      {state === 'shown' && found ? (
        <div className="term-card loose" role="group" aria-label={found.name} style={{ width }}>
          <TermWays name={found.name} means={found.means} />
          {found.left !== null && found.left <= 3 && (
            <span className="term-said">{found.left === 0 ? 'That was the last look-up for today.' : `${found.left} more ${found.left === 1 ? 'look-up' : 'look-ups'} today.`}</span>
          )}
        </div>
      ) : (
        <>
          {/* Pressing it must not let go of the marked words, or there would be nothing left to ask about. */}
          <button type="button" className="lookup-ask" onPointerDown={(event) => event.preventDefault()} onClick={ask} disabled={state === 'asking'}>
            {state === 'asking' ? 'Looking it up' : 'What does this mean?'}
          </button>
          {trouble && (
            <span className="lookup-trouble" role="alert">
              {trouble}
            </span>
          )}
        </>
      )}
    </div>,
    document.body,
  );
}
