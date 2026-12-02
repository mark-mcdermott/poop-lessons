// Takes the ground off a picture of a product, so it can stand on whatever
// colour the shop gives it.
//
// Printful's mock-ups of clothes come on pure white. Everything pure white
// that can be reached from the edge of the picture is the ground, and goes;
// then the pixel or two of off-white where the ground meets the thing go too.
// The fill stops at anything that is not pure white, which is what keeps a
// white hoodie whole: its cloth is a shade off white all over, and its
// outline is darker still.
//
// A picture that is mostly empty (a sticker in the middle of a large square)
// is also cut down to the thing itself, with a sliver of room round it. A
// garment is left on its own canvas, so every colour of it is framed alike.

import sharp from 'sharp';

/** Pure white, give or take the last digit. */
const GROUND = 254;
/** Off-white enough to be the ground's edge, when it is right against ground already taken. */
const EDGE = 236;
/** No picture is kept wider or taller than this: the shop never shows one larger. */
const LARGEST = 1000;
/** A thing narrower and shorter than this share of its canvas is cut down to itself. */
const SMALL = 0.85;

/**
 * @param {ArrayBuffer | Buffer} bytes a PNG, JPEG or WebP
 * @returns {Promise<Buffer>} the same picture as a WebP with its ground gone
 */
export async function cutOut(bytes) {
  const { data, info } = await sharp(Buffer.from(bytes)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const least = (i) => (data[i * 4 + 3] < 8 ? 255 : Math.min(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]));

  const gone = new Uint8Array(width * height);
  const queue = [];
  const take = (x, y) => {
    const i = y * width + x;
    if (!gone[i] && least(i) >= GROUND) {
      gone[i] = 1;
      queue.push(i);
    }
  };
  for (let x = 0; x < width; x += 1) {
    take(x, 0);
    take(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    take(0, y);
    take(width - 1, y);
  }
  while (queue.length > 0) {
    const i = queue.pop();
    const x = i % width;
    const y = (i - x) / width;
    if (x > 0) take(x - 1, y);
    if (x < width - 1) take(x + 1, y);
    if (y > 0) take(x, y - 1);
    if (y < height - 1) take(x, y + 1);
  }

  // Two rounds, and no more: enough for the soft edge, not enough to eat into anything.
  for (let round = 0; round < 2; round += 1) {
    const edge = [];
    for (let y = 1; y < height - 1; y += 1) {
      for (let x = 1; x < width - 1; x += 1) {
        const i = y * width + x;
        if (!gone[i] && least(i) >= EDGE && (gone[i - 1] || gone[i + 1] || gone[i - width] || gone[i + width])) edge.push(i);
      }
    }
    for (const i of edge) gone[i] = 1;
  }

  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let i = 0; i < width * height; i += 1) {
    if (gone[i]) {
      data[i * 4 + 3] = 0;
    } else if (data[i * 4 + 3] >= 8) {
      const x = i % width;
      const y = (i - x) / width;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }

  let picture = sharp(data, { raw: { width, height, channels: 4 } });
  const wide = right - left + 1;
  const tall = bottom - top + 1;
  if (right >= 0 && wide < width * SMALL && tall < height * SMALL) {
    const side = Math.round(Math.max(wide, tall) * 1.04);
    const clear = { r: 0, g: 0, b: 0, alpha: 0 };
    picture = picture.extract({ left, top, width: wide, height: tall }).extend({
      left: Math.floor((side - wide) / 2),
      right: Math.ceil((side - wide) / 2),
      top: Math.floor((side - tall) / 2),
      bottom: Math.ceil((side - tall) / 2),
      background: clear,
    });
  }
  // Cut first and made smaller after, in two goes: sharp would otherwise do the two in an order of its own.
  const cut = await picture.png().toBuffer();
  return sharp(cut).resize({ width: LARGEST, height: LARGEST, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
}
