import type { Rect } from "./api";
import { draw } from "./camera";

export interface Code { code: string; format: string; box: Rect }
type Detector = { detect(c: HTMLCanvasElement): Promise<{ rawValue: string; format: string; boundingBox: DOMRectReadOnly }[]> };
let ready: Promise<Detector> | null = null;

// Safari has no barcode reader, so one is bundled. It loads only when a camera screen opens.
const detector = () => (ready ??= (async () => {
  const [{ BarcodeDetector, prepareZXingModule }, wasm] = await Promise.all([import("barcode-detector/ponyfill"), import("zxing-wasm/reader/zxing_reader.wasm?url")]);
  prepareZXingModule({ overrides: { locateFile: () => wasm.default } });
  return new BarcodeDetector({ formats: ["ean_13", "ean_8", "upc_a", "upc_e"] }) as Detector;
})().catch((err) => { ready = null; throw err; }));

export async function readCodes(v: HTMLVideoElement): Promise<Code[]> {
  const d = await detector();
  if (!v.videoWidth) return [];
  const { canvas: c } = draw(v, v.videoWidth, v.videoHeight, 1280, "codes");
  return (await d.detect(c)).map(({ rawValue, format, boundingBox: b }) => ({
    code: rawValue, format, box: { x: b.x / c.width, y: b.y / c.height, width: b.width / c.width, height: b.height / c.height },
  }));
}
