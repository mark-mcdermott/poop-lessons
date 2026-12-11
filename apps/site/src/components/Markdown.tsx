import { parseDiagram } from '@pooplessons/lessons';
import { Children, isValidElement, type ReactNode } from 'react';
import ReactMarkdown, { defaultUrlTransform } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Diagram } from './Diagram';
import { SayWord } from './SayWord';
import { MathBlock } from './MathBlock';
import { Term } from './Term';
import { readPicture } from '@pooplessons/lessons';
import { Photo } from './Photo';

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
  // The other asides. Each has a colour of its own, so a course's lessons do not all look alike.
  [/^\s*common mix-?up\b/i, 'mixup'],
  [/^\s*in plain words\b/i, 'plain'],
  [/^\s*picture this\b/i, 'picture'],
  [/^\s*where you(['’]ve| have) seen it\b/i, 'seen'],
  [/^\s*who figured (this|it) out\b/i, 'who'],
  [/^\s*by the numbers\b/i, 'numbers'],
  // Something for the reader to do then and there, with nothing but themselves.
  [/^\s*try (it|this)\b/i, 'try'],
  // Something to go and see or hear: its words are what to look for, and the box has a way to look.
  [/^\s*(watch|listen)\b/i, 'watch'],
];

/** What a "Watch:" or "Listen:" box says to look for, with its label taken off. */
function lookedFor(opening: string): string {
  return opening
    .replace(/^\s*(watch|listen)\s*:?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
}

/** A link that is not a place to go but a word to be heard: "say:fr". */
const SAY = /^say:([A-Za-z0-9-]+)$/;

/**
 * A lesson's text. It is the model's markdown, and no HTML in it is ever run.
 *
 * Three things in it are set apart from the run of the words. A fenced block
 * marked `math` is a line of figures, set large on its own. One marked
 * `diagram` says what a drawing holds, and the drawing is made here. And a
 * quotation that opens "Key idea:", "Example:", "Note:", "The obvious question:"
 * or "Weird but true:" is a coloured box. One that opens "Watch:" or "Listen:" is a
 * box with a way to go and find what it names, and "Try it:" one with something
 * to do. A link to "say:fr" is a word of French with a button to hear it, and
 * one to "term" is a name that can be touched to see what it is.
 */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        // "say:" is this site's own, for a word to be heard. Every other address is cleaned as it always was.
        urlTransform={(url) => (SAY.test(url) ? url : defaultUrlTransform(url))}
        components={{
          a({ href, title, children: inside }) {
            const said = SAY.exec(href ?? '');
            if (said) return <SayWord language={said[1]!} words={wordsOf(inside)}>{inside}</SayWord>;
            // A term to be touched carries what it is as the link's title. Without one there is nothing to show, and it is only words.
            if (href === 'term') return title?.trim() ? <Term name={wordsOf(inside).trim()} means={title.trim()}>{inside}</Term> : <>{inside}</>;
            return <a href={href}>{inside}</a>;
          },
          pre({ children: inside }) {
            const code = Children.toArray(inside).find((child) => isValidElement<{ className?: string; children?: ReactNode }>(child));
            const kind = isValidElement<{ className?: string }>(code) ? (code.props.className ?? '') : '';
            const text = wordsOf(code).replace(/\n$/, '');
            if (/\blanguage-diagram\b/.test(kind)) {
              const diagram = parseDiagram(text);
              // One that cannot be drawn is left out: the words around it were written to stand without it.
              return diagram ? <Diagram diagram={diagram} /> : null;
            }
            if (/\blanguage-math\b/.test(kind)) return <MathBlock text={text} />;
            if (/\blanguage-photo\b/.test(kind)) {
              const picture = readPicture(text);
              // As with a diagram: one that cannot be shown is left out, and the words stand without it.
              return picture ? <Photo picture={picture} /> : null;
            }
            return <pre>{inside}</pre>;
          },
          blockquote({ children: inside }) {
            const opening = wordsOf(inside);
            const kind = CALLOUTS.find(([pattern]) => pattern.test(opening))?.[1];
            if (kind === 'watch') {
              // What to look for is a search, never an address: a lesson's writer cannot know that a video is there,
              // and a search for a named piece or player always finds something.
              const query = lookedFor(opening);
              return (
                <aside className="callout" data-kind="watch">
                  {inside}
                  {query && (
                    <p>
                      <a className="watch-link" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`} target="_blank" rel="noopener noreferrer">
                        Find it on YouTube
                        <span aria-hidden="true"> ↗</span>
                      </a>
                    </p>
                  )}
                </aside>
              );
            }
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
