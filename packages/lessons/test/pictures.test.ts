import { describe, expect, it } from 'vitest';
import { pictureAsks, plainCredit, readPicture, readWikiImage, readWikiSearch, wikiImageUrl, wikiSearchUrl, withPictures, type Picture } from '../src/pictures';

const body = ['The first image of a black hole was made in 2019.', '', '> **Photo:** Messier 87 | The glowing ring of gas round the black hole in M87.', '', 'It took eight telescopes.', '', '> **Photo:** "Event Horizon Telescope"', '', '> **Key idea:** A ring, not a disc.'].join('\n');

const picture: Picture = {
  src: 'https://upload.wikimedia.org/wikipedia/commons/thumb/4/4f/Black_hole.jpg/960px-Black_hole.jpg',
  width: 960,
  height: 560,
  caption: 'The glowing ring of gas round the black hole in M87.',
  credit: 'Event Horizon Telescope',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
  page: 'https://commons.wikimedia.org/wiki/File:Black_hole.jpg',
  title: 'Messier 87',
};

describe('a picture in a lesson', () => {
  it('reads what a lesson asks to have looked up, with or without a caption', () => {
    expect(pictureAsks(body).map(({ query, caption }) => ({ query, caption }))).toEqual([
      { query: 'Messier 87', caption: 'The glowing ring of gas round the black hole in M87.' },
      { query: 'Event Horizon Telescope', caption: '' },
    ]);
    expect(pictureAsks('> **Key idea:** Nothing to see.')).toEqual([]);
    expect(pictureAsks('> **Photo:**   | a caption for nothing')).toEqual([]);
  });

  it('puts a found picture where it was asked for, and takes out one that was not found', () => {
    const made = withPictures(body, (ask) => (ask.query === 'Messier 87' ? picture : null));
    expect(made).toContain('```photo\n');
    expect(made).not.toContain('**Photo:**');
    expect(made).not.toContain('"Event Horizon Telescope"\n');
    expect(made).toContain('It took eight telescopes.\n\n> **Key idea:** A ring, not a disc.');
    // And the page reads it back as it went in.
    expect(readPicture(/```photo\n([\s\S]*?)\n```/.exec(made)![1]!)).toEqual(picture);
  });

  it('reads nothing out of a block that is not a picture', () => {
    expect(readPicture('{"src":"javascript:alert(1)"}')).toBeNull();
    // Nor one from anywhere but Wikipedia, however well it is made up.
    expect(readPicture(JSON.stringify({ ...picture, src: 'https://example.com/tracker.gif' }))).toBeNull();
    expect(readPicture('not json')).toBeNull();
  });
});

describe('what Wikipedia answers', () => {
  const search = {
    query: {
      pages: [
        { title: 'Event Horizon Telescope', index: 2, pageimage: 'EHT.jpg', thumbnail: { source: 'https://upload.wikimedia.org/eht.jpg', width: 960, height: 640 } },
        { title: 'Messier 87', index: 1, pageimage: 'Black_hole.jpg', fullurl: 'https://en.wikipedia.org/wiki/Messier_87', thumbnail: { source: 'https://upload.wikimedia.org/m87.jpg', width: 960, height: 560 } },
        { title: 'M87 (disambiguation)', index: 3 },
      ],
    },
  };

  it('takes the best match that has a picture at its head', () => {
    expect(readWikiSearch(search)).toEqual({ title: 'Messier 87', file: 'Black_hole.jpg', src: 'https://upload.wikimedia.org/m87.jpg', width: 960, height: 560 });
  });

  it('has nothing where no article has a picture worth showing', () => {
    expect(readWikiSearch({ query: { pages: [{ title: 'M87 (disambiguation)', index: 1 }] } })).toBeNull();
    expect(readWikiSearch({ query: { pages: [{ title: 'A logo', index: 1, pageimage: 'Logo.svg', thumbnail: { source: 'https://upload.wikimedia.org/logo.png', width: 960, height: 960 } }] } })).toBeNull();
    expect(readWikiSearch({ query: { pages: [{ title: 'Tiny', index: 1, pageimage: 'Tiny.jpg', thumbnail: { source: 'https://upload.wikimedia.org/tiny.jpg', width: 120, height: 90 } }] } })).toBeNull();
    expect(readWikiSearch({ batchcomplete: true })).toBeNull();
    expect(readWikiSearch(null)).toBeNull();
  });

  const image = (extmetadata: Record<string, { value: string }>) => ({ query: { pages: [{ imageinfo: [{ descriptionurl: 'https://commons.wikimedia.org/wiki/File:Black_hole.jpg', extmetadata }] }] } });

  it('reads who made a picture and on what terms', () => {
    expect(readWikiImage(image({ Artist: { value: '<a href="//eso.org">Event Horizon <b>Telescope</b></a>' }, LicenseShortName: { value: 'CC BY 4.0' }, LicenseUrl: { value: 'https://creativecommons.org/licenses/by/4.0' } }))).toEqual({
      credit: 'Event Horizon Telescope',
      license: 'CC BY 4.0',
      licenseUrl: 'https://creativecommons.org/licenses/by/4.0',
      page: 'https://commons.wikimedia.org/wiki/File:Black_hole.jpg',
    });
  });

  it('will not show a picture whose terms are not free ones, or whose maker cannot be named when the terms ask it', () => {
    expect(readWikiImage(image({ Artist: { value: 'A studio' }, LicenseShortName: { value: 'Fair use' } }))).toBeNull();
    expect(readWikiImage(image({ Artist: { value: 'Somebody' } }))).toBeNull();
    expect(readWikiImage(image({ LicenseShortName: { value: 'CC BY-SA 3.0' } }))).toBeNull();
    expect(readWikiImage({ query: { pages: [{}] } })).toBeNull();
  });

  it('shows one in the public domain with nobody to name', () => {
    expect(readWikiImage(image({ LicenseShortName: { value: 'Public domain' } }))).toMatchObject({ credit: 'Unknown', license: 'Public domain', licenseUrl: null });
  });

  it('keeps a credit to a line of plain words', () => {
    expect(plainCredit('NASA&#039;s <i>Hubble</i> &amp; ESA')).toBe("NASA's Hubble & ESA");
    expect(plainCredit('x'.repeat(200)).length).toBe(90);
  });

  it('asks Wikipedia for free pictures only, by the name looked up', () => {
    expect(wikiSearchUrl('Messier 87')).toContain('gsrsearch=Messier+87');
    expect(wikiSearchUrl('Messier 87')).toContain('pilicense=free');
    expect(wikiImageUrl('Black hole.jpg')).toContain('titles=File%3ABlack+hole.jpg');
  });
});
