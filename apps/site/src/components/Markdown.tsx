import { parseDiagram } from '@pooplessons/lessons';
import { Children, isValidElement, type ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Diagram } from './Diagram';

/** The words in a piece of what was rendered, with the markup taken off. */
function wordsOf(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(wordsOf).join('');
  if (isValidElement<{ children?: ReactNode }>(node)) return wordsOf(node.props.children);
  return '';
}

/** The kinds of box a quotation can be, by the word it opens with. Anything else is a plain quotation. */
const CALLOUTS: [RegExp, string][] = [
  [/^\s*key (idea|point)\b/i, 'key'],
  [/^\s*(worked )?example\b/i, 'example'],
  [/^\s*(note|caution|careful|warning)\b/i, 'note'],
  // The two asides: what a newcomer would ask at that point, and the true thing worth repeating.
  [/^\s*the obvious question\b/i, 'question'],
  [/^\s*weird but true\b/i, 'weird'],
];

/**
 * A lesson's text. It is the model's markdown, and no HTML in it is ever run.
 *
 * Three things in it are set apart from the run of the words. A fenced block
 * marked `math` is a line of figures, set large on its own. One marked
 * `diagram` says what a drawing holds, and the drawing is made here. And a
 * quotation that opens "Key idea:", "Example:", "Note:", "The obvious question:"
 * or "Weird but true:" is a coloured box.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          pre({ children: inside }) {
            const code = Children.toArray(inside).find((child) => isValidElement<{ className?: string; children?: ReactNode }>(child));
            const kind = isValidElement<{ className?: string }>(code) ? (code.props.className ?? '') : '';
            const text = wordsOf(code).replace(/\n$/, '');
            if (/\blanguage-diagram\b/.test(kind)) {
              const diagram = parseDiagram(text);
              // One that cannot be drawn is left out: the words around it were written to stand without it.
              return diagram ? <Diagram diagram={diagram} /> : null;
            }
            if (/\blanguage-math\b/.test(kind)) {
              return (
                <div className="display-math">
                  {text.split('\n').map((line, index) => (
                    <div key={index}>{line.trim()}</div>
                  ))}
                </div>
              );
            }
            return <pre>{inside}</pre>;
          },
          blockquote({ children: inside }) {
            const opening = wordsOf(inside);
            const kind = CALLOUTS.find(([pattern]) => pattern.test(opening))?.[1];
            return kind ? (
              <aside className="callout" data-kind={kind}>
                {inside}
              </aside>
            ) : (
              <blockquote>{inside}</blockquote>
            );
          },
        }}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
