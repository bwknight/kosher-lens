/** Small grayscale picture of a camera frame. */
export interface Gray { data: Uint8Array; width: number; height: number }
export interface Reading { dx: number; dy: number; steady: boolean; cut: boolean; changed: boolean }

const REACH = 12, STEP = 2;

/** How far the scene moved from `a` to `b`, in pixels of the small picture. Null when no shift fits well. */
export function shiftBetween(a: Gray, b: Gray): { x: number; y: number } | null {
  const { width: w, height: h } = a, side = 2 * REACH + 1;
  const cost = new Float32Array(side * side);
  let best = 0, sum = 0;
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) {
    const dx = i - REACH, dy = j - REACH;
    let sad = 0, n = 0;
    for (let y = REACH; y < h - REACH; y += STEP) for (let x = REACH; x < w - REACH; x += STEP) {
      sad += Math.abs(a.data[y * w + x]! - b.data[(y + dy) * w + x + dx]!); n++;
    }
    const k = j * side + i;
    cost[k] = sad / n; sum += cost[k]!;
    if (cost[k]! < cost[best]!) best = k;
  }
  const mean = sum / cost.length;
  if (mean < 1.5) return { x: 0, y: 0 }; // A blank wall: nothing to follow.
  const i = best % side, j = Math.floor(best / side);
  if (cost[best]! > 0.6 * mean || i === 0 || j === 0 || i === side - 1 || j === side - 1) return null;
  // Fit a parabola through the neighbours for movement smaller than one pixel.
  const fine = (l: number, r: number) => { const c = cost[best]!, d = l + r - 2 * c; return d > 0 ? Math.max(-0.5, Math.min(0.5, (l - r) / (2 * d))) : 0; };
  return { x: i - REACH + fine(cost[best - 1]!, cost[best + 1]!), y: j - REACH + fine(cost[best - side]!, cost[best + side]!) };
}

/** Average brightness on a 12 by 16 grid, 0 to 1. */
export function brightness({ data, width, height }: Gray): Float32Array {
  const sums = new Float32Array(192), counts = new Float32Array(192);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = Math.floor((y * 16) / height) * 12 + Math.floor((x * 12) / width);
    sums[i]! += data[y * width + x]! / 255; counts[i]!++;
  }
  return sums.map((s, i) => s / Math.max(1, counts[i]!));
}
const difference = (a: Float32Array, b: Float32Array) => a.reduce((s, v, i) => s + Math.abs(v - b[i]!), 0) / a.length;

/** Measures scene movement and decides whether a frame is worth sending. */
export class MotionTracker {
  private ref: Gray | null = null;
  private at = { x: 0, y: 0 };
  private grid: Float32Array | null = null;
  private sentGrid: Float32Array | null = null;
  private travelled = { x: 0, y: 0 };

  read(now: Gray): Reading {
    const grid = brightness(now), before = this.grid;
    this.grid = grid;
    if (!this.ref || !before || this.ref.width !== now.width || this.ref.height !== now.height) {
      this.ref = now; this.at = { x: 0, y: 0 };
      return { dx: 0, dy: 0, steady: false, cut: false, changed: true };
    }
    const cut = difference(grid, before) > 0.25;
    // Measured against a reference frame that is kept for a while, so tiny errors don't add up.
    const s = cut ? null : shiftBetween(this.ref, now);
    const dx = s ? (s.x - this.at.x) / now.width : 0, dy = s ? (s.y - this.at.y) / now.height : 0;
    if (!s || Math.hypot(s.x, s.y) > REACH / 3) { this.ref = now; this.at = { x: 0, y: 0 }; } else this.at = s;
    this.travelled.x += dx; this.travelled.y += dy;
    const changed = !this.sentGrid || difference(grid, this.sentGrid) > 0.05 || Math.hypot(this.travelled.x, this.travelled.y) > 0.12;
    return { dx, dy, steady: !!s && Math.hypot(dx, dy) < 0.012, cut, changed };
  }
  markSent() { this.sentGrid = this.grid; this.travelled = { x: 0, y: 0 }; }
}
