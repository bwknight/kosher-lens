/**
 * Runs the full server with a scripted AI, so the app and dashboard can be tried without an API key.
 * Usage: npm run demo   (needs DATABASE_URL; use a throwaway database, because it adds sample scans)
 */
import { randomUUID } from "node:crypto";
import sharp from "sharp";
import type { Vision } from "../src/ai/vision.js";
import { createProduct, addSighting, recordItem, startScan, verdictFor } from "../src/catalog.js";
import { openDb } from "../src/db/index.js";
import { aiUsage, devices, scans } from "../src/db/schema.js";
import { ImageStore } from "../src/images.js";
import { lookupOpenFoodFacts } from "../src/openfoodfacts.js";
import { buildServer, ensureAdmin } from "../src/server.js";
import { eq } from "drizzle-orm";

const SHELF = [["Demo Osem", "Bamba", "#e3412b", "ou"], ["Demo Lotus", "Biscoff", "#8f5a2a", null], ["Demo Barilla", "Spaghetti", "#24509a", "ok"], ["Demo Haribo", "Gummies", "#c9a227", null], ["Demo Heinz", "Ketchup", "#39794a", "star-k"], ["Demo Milka", "Chocolate", "#7a4fa0", null]] as const;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

/** Finds the solid coloured packs drawn in the demo shelf video. */
const vision: Vision = {
  async readPhoto() {
    await wait(1200);
    return { brand: "Demo Photo", name: "Crackers", nameEnglish: null, size: "200 g", barcode: null, ingredients: "Flour, oil, salt", symbols: [{ certifier: "ou", description: "OU", legibility: "clear", category: "pareve" }], concerns: [], symbolSideVisible: true, summary: "A box of crackers." };
  },
  async readFrame(p) {
    const { data, info } = await sharp(p.data).resize(108).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const k = p.width / info.width, products = [];
    for (const [brand, name, color, symbol] of SHELF) {
      const c = rgb(color); let x1 = 1e9, y1 = 1e9, x2 = -1, y2 = -1, n = 0;
      for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) {
        const i = (y * info.width + x) * 3;
        if (c.every((v, j) => Math.abs(v - data[i + j]!) < 22)) { n++; x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
      }
      if (n < 250) continue;
      const box = { x: x1 * k, y: y1 * k, width: (x2 - x1 + 1) * k, height: (y2 - y1 + 1) * k };
      products.push({ box, brand, name, nameEnglish: null, size: null, nameLegibility: "clear" as const, symbol: symbol ? { certifier: symbol, legibility: "clear" as const, box: { x: box.x + 10, y: box.y + 10, width: 40, height: 40 } } : null });
    }
    await wait(1500);
    return { products };
  },
  async confirmSymbol(whole) {
    await wait(2500);
    const { data } = await sharp(whole.data).resize(1, 1).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const near = [...SHELF].sort((a, b) => dist(a[2], data) - dist(b[2], data))[0]!;
    return { certifier: near[3], legibility: "clear", category: "pareve" };
  },
};
const dist = (hex: string, d: Buffer) => rgb(hex).reduce((n, v, i) => n + Math.abs(v - d[i]!), 0);

const { db } = await openDb(process.env.DATABASE_URL!);
const store = new ImageStore(process.env.DATA_DIR ?? "./data");
if (!(await db.select().from(scans).limit(1)).length) {
  const ids = await db.insert(devices).values(Array.from({ length: 40 }, () => ({ tokenHash: randomUUID() }))).returning({ id: devices.id });
  const items = [];
  for (const [brand, name, size, sym] of [["Osem", "Bamba", "80 g", "ou"], ["אסם", "ביסלי גריל", "70 גרם", null], ["Haribo", "Goldbears", "200 g", null], ["Barilla", "Spaghetti", "500 g", null], ["Heinz", "Tomato Ketchup", "570 g", null], ["Tassoni", "Cedrata", "180 ml", "klbd"], ["Nabisco", "Oreo", "154 g", "ou"], ["Kinder", "Bueno", "43 g", null]] as const) {
    const p = await createProduct(db, { brand, name, size, nameAlt: null }, "demo", name === "Goldbears" ? { findings: { symbols: [{ certifier: null, description: "Plain letter K", legibility: "clear" }], concerns: [{ ingredient: "Gelatin", severity: "uncertain" }], summary: "A bag of gummy sweets." } } : {});
    if (sym) await addSighting(db, p.id, sym, "pareve");
    items.push(p);
  }
  const countries = ["IL", "IL", "IL", "US", "US", "GB", "FR", "IT", "CA"], modes = ["barcode", "barcode", "barcode", "live", "live", "photo"] as const;
  for (let i = 0; i < 260; i++) {
    const s = { scanId: randomUUID(), deviceId: ids[i % 40]!.id, mode: modes[(i * 7) % 6]!, country: countries[(i * 5) % 9]! };
    await startScan(db, s);
    await db.update(scans).set({ createdAt: new Date(Date.now() - ((i * i) % 29) * 86_400_000) }).where(eq(scans.id, s.scanId));
    const p = items[(i * 3 + (i >> 3)) % 8]!;
    await recordItem(db, s.scanId, p.id, await verdictFor(db, p, s.country));
  }
  await db.insert(aiUsage).values([{ model: "claude-opus-5-6", purpose: "photo", inputTokens: 5200, outputTokens: 600, costUsd: 0.033, millis: 6100 }, { model: "claude-haiku-5-5", purpose: "live", inputTokens: 3900, outputTokens: 700, costUsd: 0.0007, millis: 1900 }]);
}
const app = await buildServer({ db, vision, lookup: lookupOpenFoodFacts, store }, { production: false });
await ensureAdmin(db, { ADMIN_EMAIL: "demo@example.com", ADMIN_PASSWORD: "demo-password-only" });
await app.listen({ port: Number(process.env.PORT ?? 8099), host: "127.0.0.1" });
