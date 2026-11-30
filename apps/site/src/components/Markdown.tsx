import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** A lesson's text. It is the model's markdown, and no HTML in it is ever run. */
export function Markdown({ children }: { children: string }) {
  return (
    <div className="prose">
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{children}</ReactMarkdown>
    </div>
  );
}
