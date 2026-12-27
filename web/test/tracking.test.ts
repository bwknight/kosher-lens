import { describe, expect, it } from "vitest";
import type { LiveItem } from "../src/api";
import { Badges } from "../src/badges";
import he from "../src/he.json";
import { MotionTracker, type Gray } from "../src/motion";

/** An irregular scene of overlapping blobs, seen from a camera shifted by (ox, oy) small-picture pixels. */
function view(ox: number, oy: number, seed = 1): Gray {
  const width = 72, height = 128, data = new Uint8Array(width * height);
  const f = (x: number, y: number) => 128 + 40 * Math.sin(x * 0.23 + seed) + 40 * Math.sin(y * 0.17 + x * 0.05) + 35 * Math.sin(x * 0.11 - y * 0.29 + seed * 2);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) data[y * width + x] = f(x - ox, y - oy);
  return { data, width, height };
}
const item = (id: string, x = 0.4, y = 0.4): LiveItem => ({ product: { id } as never, result: { verdict: "kosher" } as never, box: { x, y, width: 0.1, height: 0.1 } });

describe("motion", () => {
  it("adds up a slow pan without drifting", () => {
    const m = new MotionTracker(); m.read(view(0, 0));
    let x = 0, y = 0;
    for (let i = 1; i <= 100; i++) { const r = m.read(view(-0.4 * i, 0.15 * i)); x += r.dx; y += r.dy; }
    expect(x).toBeCloseTo(-40 / 72, 1); expect(y).toBeCloseTo(15 / 128, 1);
  });
  it("ignores blank scenes and notices a change of scene", () => {
    const blank = (v: number): Gray => ({ width: 72, height: 128, data: new Uint8Array(72 * 128).fill(v) });
    const m = new MotionTracker(); m.read(blank(100));
    expect(m.read(blank(101))).toMatchObject({ dx: 0, dy: 0, cut: false });
    expect(m.read(blank(240)).cut).toBe(true);
  });
  it("asks for a new frame only after the view changes", () => {
    const m = new MotionTracker(); m.read(view(0, 0)); m.markSent();
    expect(m.read(view(0, 0))).toMatchObject({ steady: true, changed: false });
    let r; for (let i = 1; i <= 5; i++) r = m.read(view(3 * i, 0));
    expect(r!.changed).toBe(true); expect(r!.steady).toBe(false);
  });
});

describe("badges", () => {
  it("places a late answer where the product is now", () => {
    const b = new Badges(), sent = b.offset;
    b.move(-0.2, 0.1); b.apply([item("a")], sent);
    expect(b.visible()[0]!.rect.x).toBeCloseTo(0.2); expect(b.visible()[0]!.rect.y).toBeCloseTo(0.5);
  });
  it("keeps only the newest answer on a pack that was read differently", () => {
    const b = new Badges(); b.apply([item("old"), item("beside", 0.6)], b.offset);
    b.move(-0.2, 0); b.apply([item("new", 0.21, 0.41)], b.offset);
    expect(b.visible().map((v) => v.lookup.product.id)).toEqual(["beside", "new"]);
  });
  it("drops a badge after two missed frames, but not while it is off screen", () => {
    const b = new Badges(); b.apply([item("a")], b.offset);
    b.move(-0.6, 0); b.apply([], b.offset); b.apply([], b.offset); expect(b.visible()).toHaveLength(0);
    b.move(0.6, 0); expect(b.visible()).toHaveLength(1);
    b.apply([], b.offset); expect(b.visible()).toHaveLength(1);
    b.apply([], b.offset); expect(b.visible()).toHaveLength(0);
  });
});

it("has Hebrew for every phrase", () => {
  const source = Object.values(import.meta.glob<string>("../src/*.{ts,tsx}", { query: "?raw", import: "default", eager: true })).join("\n");
  const used = [...source.matchAll(/\bt\("([^"]+)"\)/g)].map((m) => m[1]!.replace("\\n", "\n"));
  expect(used.length).toBeGreaterThan(50);
  expect(used.filter((k) => !(k in he))).toEqual([]);
});
