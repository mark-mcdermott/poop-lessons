import { describeDiagram, type Diagram as Drawn } from '@pooplessons/lessons';
import { useId } from 'react';

/**
 * A picture of what a lesson is explaining, drawn from the few words a model
 * gave for it. Every kind is boxes and lines in the site's own colours, laid
 * out by the page, so it fits a phone and looks like it belongs.
 */
export function Diagram({ diagram }: { diagram: Drawn }) {
  return (
    <figure className="diagram" data-kind={diagram.kind} role="img" aria-label={describeDiagram(diagram)}>
      <div className="diagram-body" aria-hidden="true">
        <Body diagram={diagram} />
      </div>
      {diagram.title && <figcaption>{diagram.title}</figcaption>}
    </figure>
  );
}

function Body({ diagram }: { diagram: Drawn }) {
  switch (diagram.kind) {
    case 'stack':
      return (
        <ol className="d-stack">
          {diagram.items.map((item, index) => (
            <li key={index}>
              {item}
              {index === 0 && <span className="d-tag">top</span>}
            </li>
          ))}
        </ol>
      );
    case 'flow':
      return (
        <ol className="d-flow">
          {diagram.steps.map((step, index) => (
            <li key={index}>
              <span className="d-number">{index + 1}</span>
              {step}
            </li>
          ))}
        </ol>
      );
    case 'timeline':
      return (
        <ol className="d-timeline">
          {diagram.events.map((event, index) => (
            <li key={index}>
              <strong>{event.when}</strong>
              <span>{event.what}</span>
            </li>
          ))}
        </ol>
      );
    case 'compare':
      return (
        <table className="d-compare">
          <thead>
            <tr>
              <td />
              {diagram.columns.map((column, index) => (
                <th key={index} scope="col">
                  {column}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {diagram.rows.map((row, index) => (
              <tr key={index}>
                <th scope="row">{row.label}</th>
                {row.values.map((value, column) => (
                  <td key={column}>{value}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    case 'grid':
      return (
        <ol className="d-grid">
          {diagram.cells.map((cell, index) => (
            <li key={index}>
              <strong>{cell.value || ' '}</strong>
              <span>{cell.label}</span>
            </li>
          ))}
        </ol>
      );
    case 'links':
      return <Links diagram={diagram} />;
    case 'bars': {
      const most = Math.max(...diagram.bars.map((bar) => bar.value), 0) || 1;
      return (
        <ol className="d-bars">
          {diagram.bars.map((bar, index) => (
            <li key={index}>
              <span>{bar.label}</span>
              <i style={{ width: `${Math.max(2, (bar.value / most) * 100)}%` }} />
              <strong>
                {bar.value.toLocaleString('en-US')}
                {diagram.unit ? (/^[%°]/.test(diagram.unit) ? diagram.unit : ` ${diagram.unit}`) : ''}
              </strong>
            </li>
          ))}
        </ol>
      );
    }
  }
}

// ---- Things in a row, and arrows between them -----------------------------------

/** How wide a letter is reckoned to be, in the drawing's own units, where the words are 16 high. Near enough to lay words out by. */
const LETTER = 8.8;
const PAD = 11;
const CHIP = 34;
/** The widest a row of words may be reckoned before it is stood on end: about what a phone's card has room for. */
const ROW_MOST = 300;

type LinksDrawn = Extract<Drawn, { kind: 'links' }>;

/**
 * Words side by side with arrows arching over them from one to another, as
 * the picture of a sentence is usually drawn. A row too long for a phone is
 * stood on end instead, the words down the left and the arrows looping out to
 * the right, so the words are never shrunk until they cannot be read.
 */
function Links({ diagram }: { diagram: LinksDrawn }) {
  const id = useId();
  const widths = diagram.items.map((item) => Math.max(30, item.length * LETTER + PAD * 2));
  const across = widths.reduce((sum, width) => sum + width, 0) + 8 * (widths.length - 1);
  const upright = across > ROW_MOST;
  // An arrow leaves and arrives a little to one side of a word's middle, so two that share a word do not lie on each other.
  const shift = (index: number, link: number) => {
    const sharing = diagram.links.map((entry, at) => (entry.from === index || entry.to === index ? at : -1)).filter((at) => at >= 0);
    return sharing.length < 2 ? 0 : (sharing.indexOf(link) - (sharing.length - 1) / 2) * 9;
  };
  const head = (strong: boolean | undefined) => `url(#${id}-${strong ? 'strong' : 'plain'})`;
  const heads = (
    <defs>
      {(['strong', 'plain'] as const).map((kind) => (
        <marker key={kind} id={`${id}-${kind}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth={kind === 'strong' ? 4.2 : 5.5} markerHeight={kind === 'strong' ? 4.2 : 5.5} orient="auto-start-reverse">
          <path d="M0 0L10 5L0 10z" fill={kind === 'strong' ? 'var(--color-ink)' : 'var(--color-soft)'} />
        </marker>
      ))}
    </defs>
  );
  const stroke = (strong: boolean | undefined) => ({ fill: 'none', stroke: strong ? 'var(--color-ink)' : 'var(--color-soft)', strokeWidth: strong ? 3 : 1.6, strokeLinecap: 'round' as const, markerEnd: head(strong) });
  const chip = (x: number, y: number, width: number, text: string, key: number) => (
    <g key={key}>
      <rect x={x} y={y} width={width} height={CHIP} rx={9} fill="var(--color-white)" stroke="var(--color-ink)" strokeWidth={2} />
      <text x={x + width / 2} y={y + CHIP / 2 + 5.5} textAnchor="middle" fontSize={16} fontWeight={700} fill="var(--color-ink)">
        {text}
      </text>
    </g>
  );

  if (!upright) {
    const lefts: number[] = [];
    widths.reduce((x, width, index) => ((lefts[index] = x), x + width + 8), 1);
    const middle = (index: number) => lefts[index]! + widths[index]! / 2;
    // The further apart two words are, the higher the arrow between them arches, so a long one clears the short ones under it.
    const rise = (link: { from: number; to: number }) => Math.min(84, 22 + Math.abs(middle(link.from) - middle(link.to)) * 0.32);
    const top = Math.max(...diagram.links.map(rise)) + 8;
    return (
      <svg className="d-links" viewBox={`0 0 ${across + 2} ${top + CHIP + 2}`} width={across + 2} role="presentation">
        {heads}
        {diagram.links.map((link, at) => {
          const from = middle(link.from) + shift(link.from, at);
          const to = middle(link.to) + shift(link.to, at);
          const peak = top - rise(link) * 1.3;
          return <path key={at} d={`M${from} ${top - 2}C${from} ${peak} ${to} ${peak} ${to} ${top - 4}`} {...stroke(link.strong)} />;
        })}
        {diagram.items.map((item, index) => chip(lefts[index]!, top, widths[index]!, item, index))}
      </svg>
    );
  }

  const wide = Math.max(...widths);
  const gap = 10;
  const middle = (index: number) => index * (CHIP + gap) + CHIP / 2 + 1;
  const reach = (link: { from: number; to: number }) => Math.min(96, 20 + Math.abs(link.from - link.to) * 17);
  const out = Math.max(...diagram.links.map(reach));
  return (
    <svg className="d-links" viewBox={`0 0 ${wide + out + 12} ${diagram.items.length * (CHIP + gap) - gap + 2}`} width={wide + out + 12} role="presentation">
      {heads}
      {diagram.links.map((link, at) => {
        const from = middle(link.from) + shift(link.from, at) * 0.7;
        const to = middle(link.to) + shift(link.to, at) * 0.7;
        const far = wide + 2 + reach(link) * 1.3;
        return <path key={at} d={`M${wide + 3} ${from}C${far} ${from} ${far} ${to} ${wide + 6} ${to}`} {...stroke(link.strong)} />;
      })}
      {diagram.items.map((item, index) => chip(1, index * (CHIP + gap) + 1, wide, item, index))}
    </svg>
  );
}
