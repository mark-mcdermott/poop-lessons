// A little fuss when an answer is right. The first right answer this browser
// ever sees gets confetti. After that, most get nothing, and now and then one
// gets a small flourish: never on a fixed beat, so it stays a surprise. Anyone
// who has asked their device for less motion gets none of it.

const KEY = 'pooplessons.cheer';
/** How many small flourishes there are to go round. The stylesheet has a `data-cheer` rule for each. */
export const FLOURISHES = 10;

interface Kept {
  /** Whether the confetti for a first right answer has been thrown. */
  first: boolean;
  /** Right answers since the last flourish. */
  since: number;
  /** How many right answers the next flourish waits for. */
  wait: number;
  /** Which flourish comes next. */
  turn: number;
}

/** Somewhere from 7 to 12 right answers between one flourish and the next. */
function someWait(): number {
  return 7 + Math.floor(Math.random() * 6);
}

function kept(): Kept {
  try {
    const found = JSON.parse(window.localStorage.getItem(KEY) ?? 'null') as Partial<Kept> | null;
    if (found && typeof found.since === 'number' && typeof found.wait === 'number') {
      return { first: found.first === true, since: found.since, wait: found.wait, turn: found.turn ?? 0 };
    }
  } catch {
    // Nothing usable kept: start again.
  }
  return { first: false, since: 0, wait: someWait(), turn: 0 };
}

function keep(next: Kept): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // A browser that will not keep it just cheers a little more often.
  }
}

export function calm(): boolean {
  return typeof window === 'undefined' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Counts one right answer and says what it has earned: `'confetti'` for the
 * first ever, the number of a flourish (1 to `FLOURISHES`) every so often,
 * and `null` the rest of the time.
 */
export function rightAnswer(): 'confetti' | number | null {
  if (calm()) return null;
  const now = kept();
  if (!now.first) {
    keep({ ...now, first: true, since: 0 });
    return 'confetti';
  }
  if (now.since + 1 < now.wait) {
    keep({ ...now, since: now.since + 1 });
    return null;
  }
  keep({ first: true, since: 0, wait: someWait(), turn: (now.turn + 1) % FLOURISHES });
  return now.turn + 1;
}

const COLOURS = ['#f6c44f', '#d76b4a', '#392417', '#fcf6eb', '#7fc8a9'];

/** Throws confetti up from the bottom of the screen, once. It clears up after itself. */
export function confetti(): void {
  if (calm()) return;
  const canvas = document.createElement('canvas');
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const [width, height] = [window.innerWidth, window.innerHeight];
  canvas.width = width * scale;
  canvas.height = height * scale;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:50';
  const context = canvas.getContext('2d');
  if (!context) return;
  document.body.append(canvas);
  context.scale(scale, scale);

  // Two handfuls, thrown from the bottom corners towards the middle.
  const pieces = Array.from({ length: 140 }, (_, index) => {
    const fromLeft = index % 2 === 0;
    const angle = (fromLeft ? -Math.PI / 3 : (-2 * Math.PI) / 3) + (Math.random() - 0.5) * 0.9;
    const speed = (0.55 + Math.random() * 0.75) * Math.sqrt(height) * 0.95;
    return {
      x: fromLeft ? -10 : width + 10,
      y: height + 10,
      vx: Math.cos(angle) * speed * (0.5 + (width / 900) * 0.5),
      vy: Math.sin(angle) * speed,
      size: 6 + Math.random() * 7,
      turn: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.4,
      colour: COLOURS[index % COLOURS.length]!,
      round: index % 5 === 0,
    };
  });

  const began = performance.now();
  let last = began;
  function frame(now: number) {
    const step = Math.min((now - last) / 16.7, 3);
    last = now;
    const age = now - began;
    context!.clearRect(0, 0, width, height);
    context!.globalAlpha = age > 2600 ? Math.max(0, 1 - (age - 2600) / 700) : 1;
    for (const piece of pieces) {
      piece.vy += 0.42 * step;
      piece.vx *= 0.992 ** step;
      piece.x += piece.vx * step;
      piece.y += piece.vy * step;
      piece.turn += piece.spin * step;
      context!.save();
      context!.translate(piece.x, piece.y);
      context!.rotate(piece.turn);
      context!.fillStyle = piece.colour;
      if (piece.round) {
        context!.beginPath();
        context!.arc(0, 0, piece.size / 2, 0, Math.PI * 2);
        context!.fill();
      } else {
        // A flat piece seen edge on now and then, which is what makes it flutter.
        context!.fillRect(-piece.size / 2, (-piece.size / 2) * Math.cos(piece.turn * 2), piece.size, piece.size * Math.cos(piece.turn * 2));
      }
      context!.restore();
    }
    if (age < 3300) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}
