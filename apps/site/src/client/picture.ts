// Making a picture somebody chose into the small square the site keeps.
//
// It is done here, in the browser, before anything is sent: a photograph off
// a phone is several megabytes, and what is wanted of it is a disc the size
// of a thumbnail. Drawing it afresh also leaves behind whatever the file
// carried besides the picture, such as where it was taken.

/** The picture is kept this many pixels square: enough for the largest it is shown, on a sharp screen. */
export const AVATAR_SIDE = 256;

/** What a file chooser is asked to offer. */
export const PICTURE_TYPES = 'image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif';

/** Thrown when a file somebody chose cannot be made into a picture. The message is for them. */
export class NotAPicture extends Error {}

/**
 * The middle square of a picture, shrunk, as a WebP (or a JPEG where a
 * browser cannot make a WebP).
 */
export async function squarePicture(file: Blob, side = AVATAR_SIDE): Promise<Blob> {
  let drawn: ImageBitmap;
  try {
    // Turned the way its camera says it was held.
    drawn = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new NotAPicture('That file could not be read as a picture. Try a JPEG or a PNG.');
  }
  const least = Math.min(drawn.width, drawn.height);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const context = canvas.getContext('2d');
  if (!context || least === 0) throw new NotAPicture('That picture could not be used. Try another.');
  context.imageSmoothingQuality = 'high';
  context.drawImage(drawn, (drawn.width - least) / 2, (drawn.height - least) / 2, least, least, 0, 0, side, side);
  drawn.close();
  const as = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.86));
  // A browser that cannot write a WebP hands back a PNG under that name, which would be far larger.
  const webp = await as('image/webp');
  const made = webp?.type === 'image/webp' ? webp : await as('image/jpeg');
  if (!made) throw new NotAPicture('That picture could not be used. Try another.');
  return made;
}
