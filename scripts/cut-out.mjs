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
// Some ground cannot be reached from the edge: the space inside a mug's
// handle, or between a bag's straps. It is the same pure white, shut in by the
// thing itself. So a patch of pure white that is shut in and is big enough to
// be a gap, not a glint, goes as well. The shade-off-white rule still holds: a
// white shirt has no pure white patch of any size, so it is not touched.
//
// A picture that is mostly empty (a sticker in the middle of a large square)
// is also cut down to the thing itself, with a sliver of room round it. A
// garment is left on its own canvas, so every colour of it is framed alike.

import sharp from 'sharp';

/** Pure white, give or take the last digit. */
const GROUND = 254;
/** A shut-in patch of pure white this share of the picture or more is a gap in the thing, and goes. Smaller is a highlight on it, and stays. */
const GAP = 0.004;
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
/** A shadow's pale grey: lighter than this, and with next to no colour in it. */
const SHADOW = 238;
const GREY = 10;

/**
 * @param bytes the picture as it came
 * @param options `shadow: true` for a thing photographed standing on the ground, a mug say, whose soft shadow is
 * part of the ground and goes with it. It is not for cloth: a white shirt is as pale as a shadow all over.
 */
export async function cutOut(bytes, { shadow = false } = {}) {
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

  // The ground that is shut in: every patch of pure white left is walked, and one big enough to be a gap goes.
  const seen = new Uint8Array(width * height);
  for (let start = 0; start < width * height; start += 1) {
    if (gone[start] || seen[start] || least(start) < GROUND) continue;
    const patch = [start];
    seen[start] = 1;
    for (let at = 0; at < patch.length; at += 1) {
      const i = patch[at];
      const x = i % width;
      for (const next of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (next < 0 || next >= width * height || gone[next] || seen[next] || least(next) < GROUND) continue;
        seen[next] = 1;
        patch.push(next);
      }
    }
    if (patch.length >= width * height * GAP) for (const i of patch) gone[i] = 1;
  }

  // A shadow on the ground: the pale grey that lies against ground already gone, followed as far as it runs. A
  // mug's own white is shut off from it by the darker line where the mug meets what it stands on.
  if (shadow) {
    const pale = (i) => {
      const [red, green, blue] = [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
      return Math.min(red, green, blue) >= SHADOW && Math.max(red, green, blue) - Math.min(red, green, blue) <= GREY;
    };
    const edge = [];
    for (let i = 0; i < width * height; i += 1) if (gone[i]) edge.push(i);
    while (edge.length > 0) {
      const i = edge.pop();
      const x = i % width;
      for (const next of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (next < 0 || next >= width * height || gone[next] || !pale(next)) continue;
        gone[next] = 1;
        edge.push(next);
      }
    }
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

/** The white of the vinyl a sticker is cut from, a touch warm so it sits with the site's paper. */
const VINYL = { r: 255, g: 253, b: 248 };
/** How wide the white edge is, as a share of the picture's longer side. */
const EDGE_SHARE = 0.022;
/** An outline lighter than this already reads as the sticker's own white edge. */
const LIGHT = 205;

/**
 * Gives a picture of a sticker the white edge the real one has.
 *
 * A die-cut sticker is printed on white vinyl and cut a little outside its
 * artwork, so there is a rim of white all round it. The picture kept here is
 * the artwork with its ground taken off, and for a design with a dark outline
 * that rim went with the ground: it showed as the bare drawing, and the
 * shadow the shop lays under a sticker could hardly be seen against it.
 *
 * A design whose own outline is already light (it was drawn with its edge)
 * is left as it is.
 *
 * @param {Buffer} bytes a picture with its ground gone, as cutOut leaves it
 * @returns {Promise<Buffer>} the same as a WebP, with the rim if it had none
 */
export async function withEdge(bytes) {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width, height } = info;
  const solid = (x, y) => x >= 0 && y >= 0 && x < width && y < height && data[(y * width + x) * 4 + 3] > 128;

  // The outline is every solid pixel with nothing beside it. How light it is says whether the edge is there already.
  const lights = [];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!solid(x, y) || (solid(x - 1, y) && solid(x + 1, y) && solid(x, y - 1) && solid(x, y + 1))) continue;
      // A few pixels in from the outline, past where it fades into nothing.
      const inward = [
        [x + 4, y],
        [x - 4, y],
        [x, y + 4],
        [x, y - 4],
      ].find(([px, py]) => solid(px, py) && solid(px + (px - x) / 4, py + (py - y) / 4));
      if (!inward) continue;
      const i = (inward[1] * width + inward[0]) * 4;
      lights.push((data[i] + data[i + 1] + data[i + 2]) / 3);
    }
  }
  if (lights.length === 0) return bytes;
  lights.sort((one, other) => one - other);
  if (lights[Math.floor(lights.length / 2)] >= LIGHT) return bytes;

  // The rim is the drawing's own shape grown outward: its alpha, blurred, and made hard again a rim's width out.
  const rim = Math.max(4, Math.round(Math.max(width, height) * EDGE_SHARE));
  const pad = rim * 2;
  const wide = width + pad * 2;
  const tall = height + pad * 2;
  const shape = Buffer.alloc(wide * tall);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) shape[(y + pad) * wide + x + pad] = data[(y * width + x) * 4 + 3];
  const blurred = await sharp(shape, { raw: { width: wide, height: tall, channels: 1 } })
    .blur(rim * 0.75)
    .raw()
    .toBuffer({ resolveWithObject: true });
  // However many channels it comes back with, the first is the shape.
  const soft = (at) => blurred.data[at * blurred.info.channels];
  const out = Buffer.alloc(wide * tall * 4);
  for (let y = 0; y < tall; y += 1) {
    for (let x = 0; x < wide; x += 1) {
      const at = y * wide + x;
      // A blurred edge is half there at the edge itself and about a tenth there one rim out. A short ramp keeps the cut smooth.
      const vinyl = Math.max(0, Math.min(1, (soft(at) / 255 - 0.07) / 0.06));
      const inside = x >= pad && y >= pad && x < pad + width && y < pad + height;
      const from = inside ? ((y - pad) * width + (x - pad)) * 4 : -1;
      const ink = inside ? data[from + 3] / 255 : 0;
      const to = at * 4;
      out[to] = Math.round((inside ? data[from] : 0) * ink + VINYL.r * (1 - ink));
      out[to + 1] = Math.round((inside ? data[from + 1] : 0) * ink + VINYL.g * (1 - ink));
      out[to + 2] = Math.round((inside ? data[from + 2] : 0) * ink + VINYL.b * (1 - ink));
      out[to + 3] = Math.round(255 * Math.max(ink, vinyl));
    }
  }
  // Cut back to the sticker itself with a sliver of room, as cutOut leaves any small thing: the room made for the
  // rim to grow into would otherwise show it smaller than a sticker that came with its edge.
  let left = wide;
  let right = -1;
  let top = tall;
  let bottom = -1;
  for (let y = 0; y < tall; y += 1) {
    for (let x = 0; x < wide; x += 1) {
      if (out[(y * wide + x) * 4 + 3] < 8) continue;
      if (x < left) left = x;
      if (x > right) right = x;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
    }
  }
  const room = Math.round(Math.max(right - left, bottom - top) * 0.02);
  const whole = await sharp(out, { raw: { width: wide, height: tall, channels: 4 } })
    .extract({ left, top, width: right - left + 1, height: bottom - top + 1 })
    .extend({ top: room, bottom: room, left: room, right: room, background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  return sharp(whole).resize({ width: LARGEST, height: LARGEST, fit: 'inside', withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
}
