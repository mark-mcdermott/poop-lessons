import { mathParts, mathWithKey, type MathLegend } from '@pooplessons/lessons';
import { useEffect, useId, useRef, useState } from 'react';
import { api, said } from '../client/api';

/** What was said about a formula, kept for the visit, so opening it again asks nobody and spends nothing. */
const told = new Map<string, MathLegend['symbols']>();

/**
 * A formula set apart from the writing, with its subscripts and powers set as such. In its corner is a small
 * question mark: pressing it says what each symbol stands for, as this lesson uses it. A formula is the one place
 * where a reader can be lost by a single letter, and the sentences round it rarely stop to name them all.
 */
export function MathBlock({ text: written }: { text: string }) {
  // A formula written with its key has the answer already, and gives it the moment it is asked. One without is
  // asked about by lesson, so its button is only there on a lesson's own page.
  const { math: text, symbols: given } = mathWithKey(written);
  const lessonId = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('lesson');
  const [open, setOpen] = useState(false);
  const [symbols, setSymbols] = useState<MathLegend['symbols'] | null>(given.length > 0 ? given : null);
  const [asking, setAsking] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const id = useId();
  const key = `${lessonId}|${text}`;

  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  async function toggle() {
    if (open) return setOpen(false);
    setOpen(true);
    const had = told.get(key);
    if (had) return setSymbols(had);
    if (symbols || asking || !lessonId) return;
    setAsking(true);
    setTrouble(null);
    try {
      const legend = await api.post<MathLegend>(`/api/lessons/${lessonId}/symbols`, { math: text });
      told.set(key, legend.symbols);
      setSymbols(legend.symbols);
    } catch (thrown) {
      setTrouble(said(thrown));
    } finally {
      setAsking(false);
    }
  }

  const set = (line: string) =>
    mathParts(line.trim()).map((part, index) => (part.set === 'sub' ? <sub key={index}>{part.text}</sub> : part.set === 'sup' ? <sup key={index}>{part.text}</sup> : <span key={index}>{part.text}</span>));

  return (
    <div className="math-wrap" ref={box}>
      <div className="display-math">
        {text.split('\n').map((line, index) => (
          <div key={index}>{set(line)}</div>
        ))}
      </div>
      {(lessonId || given.length > 0) && (
        <>
          <button type="button" className="math-ask" aria-expanded={open} aria-controls={id} aria-label="What the symbols mean" title="What the symbols mean" onClick={toggle}>
            ?
          </button>
          {open && (
            <div className="math-legend" id={id} role="group" aria-label="What the symbols mean">
              {asking && <p role="status">Working out the symbols.</p>}
              {trouble && <p role="alert">{trouble}</p>}
              {symbols && (
                <dl>
                  {symbols.map((entry) => (
                    <div key={entry.symbol}>
                      <dt>{set(entry.symbol)}</dt>
                      <dd>{entry.means}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
