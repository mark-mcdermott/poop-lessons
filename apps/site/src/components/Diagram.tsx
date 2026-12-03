import { describeDiagram, type Diagram as Drawn } from '@pooplessons/lessons';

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
