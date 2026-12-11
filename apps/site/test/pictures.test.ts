// Pictures in lessons, with a stand-in for Wikipedia: nothing here reaches the network.

import { afterEach, describe, expect, it } from 'vitest';
import type { GeneratedLesson } from '@pooplessons/lessons';
import { findPicture, usePictureSource, withFoundPictures } from '../src/server/pictures';

/** A Wikipedia that knows one article, and counts what it is asked. */
function wikipedia(knows: string, license = 'CC BY 4.0') {
  const asked: string[] = [];
  usePictureSource(async (url) => {
    asked.push(url);
    const said = new URL(url).searchParams;
    if (said.get('prop') === 'imageinfo') {
      return { query: { pages: [{ imageinfo: [{ descriptionurl: 'https://commons.wikimedia.org/wiki/File:M87.jpg', extmetadata: { Artist: { value: '<b>Event Horizon Telescope</b>' }, LicenseShortName: { value: license } } }] }] } };
    }
    if (said.get('gsrsearch')?.toLowerCase() !== knows.toLowerCase()) return { batchcomplete: true };
    return { query: { pages: [{ title: knows, index: 1, pageimage: 'M87.jpg', thumbnail: { source: 'https://upload.wikimedia.org/m87.jpg', width: 960, height: 560 } }] } };
  });
  return asked;
}

const lesson = (...bodies: string[]) => ({ title: 'Black holes', segments: bodies.map((body) => ({ title: 'A part', type: 'mechanism', body, questions: [] })) }) as unknown as GeneratedLesson;

afterEach(() => usePictureSource(null));

describe('finding a lesson its pictures', () => {
  it('puts in a picture that was found, with its maker and its licence', async () => {
    wikipedia('Messier 87');
    const made = await withFoundPictures(lesson('It glows.\n\n> **Photo:** Messier 87 | The ring of gas round it.\n\nIt is far away.'));
    const body = made.segments[0]!.body;
    expect(body).toContain('```photo');
    expect(body).toContain('"caption":"The ring of gas round it."');
    expect(body).toContain('"credit":"Event Horizon Telescope"');
    expect(body).toContain('"license":"CC BY 4.0"');
    expect(body).not.toContain('**Photo:**');
  });

  it('takes out what was asked for and not found, and leaves the writing whole', async () => {
    wikipedia('Messier 87');
    const made = await withFoundPictures(lesson('It glows.\n\n> **Photo:** Something nobody has photographed | A caption.\n\nIt is far away.'));
    expect(made.segments[0]!.body).toBe('It glows.\n\nIt is far away.');
  });

  it('will not show a picture that is not free to reuse', async () => {
    wikipedia('Messier 87', 'Fair use');
    expect(await findPicture('Messier 87')).toBeNull();
  });

  it('gives a lesson no picture, and no trouble, when Wikipedia does not answer', async () => {
    usePictureSource(async () => {
      throw new Error('No answer.');
    });
    const made = await withFoundPictures(lesson('It glows.\n\n> **Photo:** Messier 87 | A caption.'));
    expect(made.segments[0]!.body).toBe('It glows.');
  });

  it('looks up only so many, and shows the same thing once', async () => {
    const asked = wikipedia('Messier 87');
    const made = await withFoundPictures(lesson('> **Photo:** Messier 87 | Once.', '> **Photo:** messier 87 | Twice.', '> **Photo:** Sagittarius A* | Another.', '> **Photo:** Cygnus X-1 | Too many.'));
    expect(made.segments.map((part) => part.body.includes('```photo'))).toEqual([true, false, false, false]);
    // Two things looked up, not four: the same one asked for twice is one, and the fourth is past the limit.
    expect(asked.filter((url) => url.includes('generator=search'))).toHaveLength(2);
  });

  it('asks Wikipedia nothing for a lesson that wants no picture', async () => {
    const asked = wikipedia('Messier 87');
    const plain = lesson('Only words.');
    expect(await withFoundPictures(plain)).toBe(plain);
    expect(asked).toHaveLength(0);
  });
});
