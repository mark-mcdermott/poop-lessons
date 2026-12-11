// A photograph in a lesson, from Wikipedia, with what its licence asks to be said under it: who made it, on what
// terms, and where it came from. The picture comes straight from Wikipedia's own servers, sized there.

import { useState } from 'react';
import type { Picture } from '@pooplessons/lessons';

export function Photo({ picture }: { picture: Picture }) {
  // A picture can be taken down from Wikipedia after a lesson was written. One that will not load is taken
  // out, caption and all, so there is never a broken frame in the middle of a lesson.
  const [gone, setGone] = useState(false);
  if (gone) return null;
  return (
    <figure className="photo">
      <a href={picture.page} target="_blank" rel="noopener noreferrer">
        <img src={picture.src} width={picture.width} height={picture.height} alt={picture.caption || picture.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => setGone(true)} />
      </a>
      <figcaption>
        {picture.caption && <span className="photo-says">{picture.caption}</span>}
        <span className="photo-credit">
          {picture.credit === 'Unknown' ? 'Photo' : `Photo: ${picture.credit}`},{' '}
          {picture.licenseUrl ? (
            <a href={picture.licenseUrl} target="_blank" rel="noopener noreferrer">
              {picture.license}
            </a>
          ) : (
            picture.license
          )}
          , via{' '}
          <a href={picture.page} target="_blank" rel="noopener noreferrer">
            Wikimedia Commons
          </a>
        </span>
      </figcaption>
    </figure>
  );
}
