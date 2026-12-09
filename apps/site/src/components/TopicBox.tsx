import { TOPIC_MAX_LENGTH } from '@pooplessons/lessons';
import { useLayoutEffect, type Ref } from 'react';

/** How near the end of its room a topic is before the reader is told how much is left. */
const NEARLY = 60;

/** A topic as it is sent: on one line, since a line break in it means nothing, and with no room at its ends. */
export const tidyTopic = (typed: string) => typed.replace(/\s+/g, ' ').trim();

/**
 * The box a topic is typed in. It is one line until more is typed, then grows
 * a line at a time up to a few, so four words look like four words and a
 * careful paragraph has room. Enter sends it, as it would in a one-line box:
 * a topic has no use for a line of its own. Near its limit it says how much
 * room is left, and until then says nothing.
 */
export function TopicBox({
  value,
  onChange,
  onEnter,
  placeholder,
  label,
  box,
  disabled,
}: {
  value: string;
  onChange: (typed: string) => void;
  /** Enter was pressed with nothing else held: whatever sends the topic. */
  onEnter?: () => void;
  placeholder?: string;
  label: string;
  box?: Ref<HTMLTextAreaElement>;
  disabled?: boolean;
}) {
  const left = TOPIC_MAX_LENGTH - value.length;
  // As tall as what is in it, up to the most the style allows. Set to nothing first, so it can shrink again.
  useLayoutEffect(() => {
    const area = typeof box === 'object' ? box?.current : null;
    if (!area) return;
    area.style.height = 'auto';
    area.style.height = `${area.scrollHeight + 4}px`;
  }, [value, box]);

  return (
    <span className="topic-box">
      <textarea
        className="topic-input"
        ref={box}
        rows={1}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value.replace(/\n/g, ' '))}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          onEnter?.();
        }}
        maxLength={TOPIC_MAX_LENGTH}
        placeholder={placeholder}
        aria-label={label}
        enterKeyHint="go"
      />
      {left <= NEARLY && (
        <small className="note topic-left" role="status">
          {left === 0 ? 'That is as long as a topic can be.' : `${left} more ${left === 1 ? 'letter' : 'letters'} of room.`}
        </small>
      )}
    </span>
  );
}
