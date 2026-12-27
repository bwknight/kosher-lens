import type { LiveItem, Lookup, Rect } from "./api";

export interface Point { x: number; y: number }
interface Badge { lookup: Lookup; box: Rect; seenAt: Point; misses: number }

const shift = (b: Rect, dx: number, dy: number): Rect => ({ ...b, x: b.x + dx, y: b.y + dy });
/** True when two boxes cover mostly the same area, so they are the same pack. */
const samePlace = (a: Rect, b: Rect) => {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x), h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 && w * h > 0.5 * Math.min(a.width * a.height, b.width * b.height);
};
const inside = (b: Rect, m: number) => b.x >= m && b.y >= m && b.x + b.width <= 1 - m && b.y + b.height <= 1 - m;

/**
 * Badge positions, as fractions of the camera frame.
 *
 * The camera keeps moving while the server works. `offset` is the total motion of the scene so far, so an answer
 * about an old frame is shifted by however far the scene has moved since that frame.
 */
export class Badges {
  private all = new Map<string, Badge>();
  offset: Point = { x: 0, y: 0 };

  private position = (b: Badge, at = this.offset) => shift(b.box, at.x - b.seenAt.x, at.y - b.seenAt.y);

  move(dx: number, dy: number) {
    this.offset = { x: this.offset.x + dx, y: this.offset.y + dy };
    // Badges a little way off screen come back when the user pans back. Distant ones are dropped.
    for (const [id, b] of this.all) {
      const p = this.position(b);
      if (p.x > 2 || p.y > 2 || p.x + p.width < -1 || p.y + p.height < -1) this.all.delete(id);
    }
  }

  visible(): { lookup: Lookup; rect: Rect }[] {
    return [...this.all.values()].map((b) => ({ lookup: b.lookup, rect: this.position(b) }))
      .filter(({ rect: r }) => { const x = r.x + r.width / 2, y = r.y + r.height / 2; return x >= 0 && x <= 1 && y >= 0 && y <= 1; })
      .sort((a, b) => a.lookup.product.id.localeCompare(b.lookup.product.id));
  }

  apply(items: LiveItem[], frameOffset: Point) {
    const ids = new Set(items.map((i) => i.product.id));
    for (const [id, b] of this.all) {
      if (ids.has(id)) continue;
      const then = this.position(b, frameOffset);
      // The same pack was read differently this time. Only the newest answer may stay on it.
      if (items.some((i) => samePlace(i.box, then))) { this.all.delete(id); continue; }
      if (!inside(then, 0.1)) continue;
      // It should have been in that frame. One miss can be a blurred frame; two means it's gone.
      if (++b.misses >= 2) this.all.delete(id);
    }
    for (const { box, ...lookup } of items) this.add(lookup, box, frameOffset);
  }

  add(lookup: Lookup, box: Rect, frameOffset: Point) { this.all.set(lookup.product.id, { lookup, box, seenAt: frameOffset, misses: 0 }); }
  update(lookup: Lookup) { const b = this.all.get(lookup.product.id); if (b) b.lookup = lookup; }
  clear() { this.all.clear(); }
}
