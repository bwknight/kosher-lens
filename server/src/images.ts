import { mkdir, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import sharp from "sharp";

/** Claude's high-resolution limits: images within them are not resized, so pixel boxes line up. */
const MAX_EDGE = 2576, MAX_TOKENS = 4784;

export function fits(w: number, h: number): boolean {
  const cw = Math.ceil(w / 28), ch = Math.ceil(h / 28);
  return cw * 28 <= MAX_EDGE && ch * 28 <= MAX_EDGE && cw * ch <= MAX_TOKENS;
}

export function fittedSize(w: number, h: number): [number, number] {
  let scale = 1;
  while (!fits(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)))) scale *= 0.98;
  return [Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale))];
}

export interface Picture { data: Buffer; width: number; height: number }

export class BadImage extends Error {}

/** Applies EXIF rotation, drops all metadata (including GPS) and fits the picture to the model limits. */
export async function preparePicture(input: Buffer): Promise<Picture> {
  try {
    const upright = await sharp(input, { limitInputPixels: 60_000_000 }).rotate().toBuffer({ resolveWithObject: true });
    const [width, height] = fittedSize(upright.info.width, upright.info.height);
    const data = await sharp(upright.data).resize(width, height, { fit: "fill" }).jpeg({ quality: 88 }).toBuffer();
    return { data, width, height };
  } catch {
    throw new BadImage("unreadable image");
  }
}

export interface Box { x: number; y: number; width: number; height: number }

/** Clamps a box to the picture; null when nothing useful is left. */
export function clampBox(b: Box, w: number, h: number): Box | null {
  const x = Math.max(0, Math.min(w, Math.round(b.x))), y = Math.max(0, Math.min(h, Math.round(b.y)));
  const x2 = Math.max(x, Math.min(w, Math.round(b.x + b.width))), y2 = Math.max(y, Math.min(h, Math.round(b.y + b.height)));
  return x2 - x < 8 || y2 - y < 8 ? null : { x, y, width: x2 - x, height: y2 - y };
}

/** Cuts out a box plus padding, enlarging small crops so fine print is easier to read. */
export async function crop(p: Picture, box: Box, padding = 0): Promise<Picture> {
  const pad = Math.round(Math.max(box.width, box.height) * padding);
  const b = clampBox({ x: box.x - pad, y: box.y - pad, width: box.width + 2 * pad, height: box.height + 2 * pad }, p.width, p.height);
  if (!b) throw new BadImage("empty crop");
  const zoom = Math.max(1, Math.min(4, 600 / Math.max(b.width, b.height)));
  const width = Math.round(b.width * zoom), height = Math.round(b.height * zoom);
  const data = await sharp(p.data).extract({ left: b.x, top: b.y, width: b.width, height: b.height })
    .resize(width, height, { fit: "fill" }).jpeg({ quality: 90 }).toBuffer();
  return { data, width, height };
}

export class ImageStore {
  constructor(private dir: string) {}
  private path = (id: string) => join(this.dir, "images", `${id}.jpg`);
  async save(p: Picture): Promise<string> {
    await mkdir(join(this.dir, "images"), { recursive: true });
    const id = randomUUID();
    await writeFile(this.path(id), p.data);
    return id;
  }
  read = (id: string) => readFile(this.path(id));
}
