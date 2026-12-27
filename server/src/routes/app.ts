import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { VisionUnavailable, type FrameReading, type Vision } from "../ai/vision.js";
import { hashToken, newToken } from "../auth.js";
import { addSighting, createProduct, enabledAgencies, identityColumns, productByBarcode, productByIdentity, recordItem, startScan, verdictFor, type Identity, type Product, type ScanContext } from "../catalog.js";
import type { Db } from "../db/index.js";
import { barcodes, devices, images, products, reports } from "../db/schema.js";
import { clampBox, crop, preparePicture, type Box, type ImageStore, type Picture } from "../images.js";
import type { BarcodeLookup } from "../openfoodfacts.js";
import { isStoreCode, normalizeGtin } from "../rules/gtin.js";
import type { Findings, Result } from "../rules/types.js";

export interface Deps { db: Db; vision: Vision; lookup: BarcodeLookup; store: ImageStore }

const Country = z.string().regex(/^[A-Z]{2}$/);
/** Counted per device, because many shoppers can share one shop's network address. */
const perMinute = (max: number) => ({ config: { rateLimit: { max, timeWindow: "1 minute", keyGenerator: (req: FastifyRequest) => req.headers.authorization ? hashToken(req.headers.authorization) : req.ip } } });
const view = (p: Product, r: Result) => ({
  product: { id: p.id, name: p.name, nameAlt: p.nameAlt, brand: p.brand, size: p.size, ingredients: p.ingredients },
  result: r,
});

export async function appRoutes(app: FastifyInstance, { db, vision, lookup, store }: Deps) {
  const deviceIds = new WeakMap<FastifyRequest, string>();
  const device = (req: FastifyRequest) => deviceIds.get(req)!;

  app.post("/devices", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (_req, reply) => {
    const token = newToken();
    await db.insert(devices).values({ tokenHash: hashToken(token) });
    return reply.code(201).send({ token });
  });

  await app.register(async (r) => {
    r.addHook("onRequest", async (req, reply) => {
      const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? "")?.[1];
      const [d] = token ? await db.select({ id: devices.id }).from(devices).where(eq(devices.tokenHash, hashToken(token))) : [];
      if (!d) return reply.code(401).send({ error: "unknown_device" });
      deviceIds.set(req, d.id);
    });

    r.get("/barcode/:code", perMinute(120), async (req, reply) => {
      const { code } = z.object({ code: z.string().max(20) }).parse(req.params);
      const q = z.object({ country: Country, symbology: z.string().optional(), scan: z.uuid().optional(), mode: z.enum(["barcode", "live"]).default("barcode") }).parse(req.query);
      const gtin = normalizeGtin(code, q.symbology);
      if (!gtin) return reply.code(422).send({ error: "invalid_barcode" });
      if (isStoreCode(gtin)) return reply.code(422).send({ error: "store_barcode" });
      const scan: ScanContext = { scanId: q.scan ?? randomUUID(), deviceId: device(req), mode: q.mode, country: q.country };
      if (!(await startScan(db, scan))) return reply.code(403).send({ error: "not_your_scan" });

      let p = await productByBarcode(db, gtin);
      if (!p || (!p.name && p.origin === "barcode" && Date.now() - p.createdAt.getTime() > 86_400_000)) {
        const found = await lookup(gtin).catch((err) => { req.log.warn({ err: String(err) }, "barcode lookup failed"); return null; });
        const { ingredients = null, ...identity } = found ?? { name: null, nameAlt: null, brand: null, size: null };
        if (!p) p = await createProduct(db, identity, found ? "openfoodfacts" : "barcode", { ingredients }, gtin);
        else if (found) [p] = await db.update(products).set({ ...identityColumns(identity), ingredients, origin: "openfoodfacts" }).where(eq(products.id, p.id)).returning() as [Product];
      }
      const result = await verdictFor(db, p, q.country);
      await recordItem(db, scan.scanId, p.id, result);
      return view(p, result);
    });

    /** Lets the app refresh a result: history rows, and live badges waiting for symbol confirmation. */
    r.get("/products/:id", perMinute(120), async (req, reply) => {
      const { id } = z.object({ id: z.uuid() }).parse(req.params);
      const { country } = z.object({ country: Country }).parse(req.query);
      const [p] = await db.select().from(products).where(eq(products.id, id));
      if (!p) return reply.code(404).send({ error: "not_found" });
      return { ...view(p, await verdictFor(db, p, country)), checking: checks.has(id) };
    });

    r.post("/photo", perMinute(10), async (req, reply) => {
      const fields: Record<string, string> = {};
      const pictures: Picture[] = [];
      for await (const part of req.parts({ limits: { files: 3, fileSize: 12_000_000, fields: 5 } })) {
        if (part.type === "file") pictures.push(await preparePicture(await part.toBuffer()));
        else fields[part.fieldname] = String(part.value);
      }
      const f = z.object({ country: Country, barcode: z.string().optional() }).parse(fields);
      if (!pictures.length) return reply.code(400).send({ error: "no_photo" });
      const scan: ScanContext = { scanId: randomUUID(), deviceId: device(req), mode: "photo", country: f.country };

      let reading;
      try {
        reading = await vision.readPhoto(pictures, await enabledAgencies(db));
      } catch (err) {
        if (!(err instanceof VisionUnavailable)) throw err;
        req.log.warn({ reason: err.reason, detail: err.message }, "photo reading unavailable");
        return reply.code(503).send({ error: err.reason === "budget" ? "ai_budget_reached" : "ai_unavailable" });
      }

      const identity: Identity = { name: reading.name, nameAlt: reading.nameEnglish, brand: reading.brand, size: reading.size };
      const findings: Findings = {
        symbols: reading.symbols.map(({ certifier, description, legibility }) => ({ certifier, description, legibility })),
        concerns: reading.concerns, summary: reading.summary,
      };
      // Only a barcode the AI read on the pack links the photo to a barcode. A barcode sent by the app
      // could belong to another item, and trusting it would let one user turn a product green for everyone.
      const seen = reading.barcode ? normalizeGtin(reading.barcode.replace(/\D/g, "")) : null;
      const claimed = f.barcode ? normalizeGtin(f.barcode) : null;
      const codeProduct = seen ? await productByBarcode(db, seen) : null;
      let p = codeProduct ?? (await productByIdentity(db, identity));
      if (claimed && claimed !== seen) findings.summary = `${findings.summary} [Photographed after scanning barcode ${claimed.replace(/^0+/, "")}]`;
      if (!p) p = await createProduct(db, identity, "photo", {}, seen ?? undefined);
      else if (seen && !codeProduct) await db.insert(barcodes).values({ code: seen, productId: p.id }).onConflictDoNothing();

      const ids = await Promise.all(pictures.map((pic) => store.save(pic)));
      await db.insert(images).values(ids.map((id) => ({ id, productId: p!.id })));
      [p] = await db.update(products).set({
        ...(p.name ? {} : identityColumns(identity)),
        findings, imageId: p.imageId ?? ids[0]!, ingredients: reading.ingredients ?? p.ingredients,
      }).where(eq(products.id, p.id)).returning() as [Product];
      for (const s of reading.symbols) {
        if (s.legibility === "clear" && s.certifier) await addSighting(db, p.id, s.certifier, s.category === "unknown" ? null : s.category);
      }
      const result = await verdictFor(db, p, f.country);
      await startScan(db, scan);
      await recordItem(db, scan.scanId, p.id, result);
      return { ...view(p, result), findings, needsSymbolPhoto: result.verdict === "unverified" && !reading.symbolSideVisible };
    });

    r.post("/live/frame", perMinute(45), async (req, reply) => {
      const q = z.object({ country: Country, scan: z.uuid() }).parse(req.query);
      const file = await req.file({ limits: { files: 1, fileSize: 4_000_000 } });
      if (!file) return reply.code(400).send({ error: "no_photo" });
      const picture = await preparePicture(await file.toBuffer());
      const scan: ScanContext = { scanId: q.scan, deviceId: device(req), mode: "live", country: q.country };
      if (!(await startScan(db, scan))) return reply.code(403).send({ error: "not_your_scan" });
      let reading: FrameReading;
      try {
        reading = await vision.readFrame(picture, await enabledAgencies(db));
      } catch (err) {
        if (!(err instanceof VisionUnavailable)) throw err;
        req.log.warn({ reason: err.reason, detail: err.message }, "frame reading unavailable");
        return reply.code(503).send({ error: err.reason === "budget" ? "ai_budget_reached" : "ai_unavailable" });
      }

      const items = [];
      const used = new Set<string>();
      for (const seen of reading.products) {
        const box = clampBox(seen.box, picture.width, picture.height);
        if (!box || seen.nameLegibility !== "clear") continue;
        const identity: Identity = { name: seen.name, nameAlt: seen.nameEnglish, brand: seen.brand, size: seen.size };
        // Without a readable brand and name there is no product to rule on, so no badge appears.
        if (!identityColumns(identity).identityKey) continue;
        let p = await productByIdentity(db, identity);
        if (!p) {
          p = await createProduct(db, identity, "live");
          const id = await store.save(await crop(picture, box, 0.05));
          await db.insert(images).values({ id, productId: p.id });
          await db.update(products).set({ imageId: id }).where(eq(products.id, p.id));
        }
        if (used.has(p.id)) continue;
        used.add(p.id);
        const result = await verdictFor(db, p, q.country);
        await recordItem(db, scan.scanId, p.id, result);
        const mark = seen.symbol && clampBox(seen.symbol.box, picture.width, picture.height);
        if (result.basis === "none" && mark && seen.symbol!.legibility === "clear" && seen.symbol!.certifier) startCheck(p.id, picture, box, mark);
        items.push({
          ...view(p, result), checking: checks.has(p.id),
          // Fractions of the picture, so the app can place badges at any preview size.
          box: { x: box.x / picture.width, y: box.y / picture.height, width: box.width / picture.width, height: box.height / picture.height },
        });
      }
      return { items };
    });

    r.post("/reports", perMinute(10), async (req, reply) => {
      const b = z.object({ productId: z.uuid(), message: z.string().trim().min(1).max(1000) }).parse(req.body);
      const [p] = await db.update(products).set({ needsReview: true, flagged: true }).where(eq(products.id, b.productId)).returning({ id: products.id });
      if (!p) return reply.code(404).send({ error: "not_found" });
      await db.insert(reports).values({ ...b, deviceId: device(req) });
      return reply.code(201).send({ ok: true });
    });
  });

  /** Opus double-checks a symbol that the live model reported. Until it agrees, the badge stays amber. */
  const checks = new Set<string>();
  const attempts = new Map<string, number>();
  function startCheck(productId: string, picture: Picture, box: Box, mark: Box) {
    const tried = attempts.get(productId) ?? 0;
    if (checks.has(productId) || checks.size >= 4 || tried >= 3) return;
    if (attempts.size > 5000) attempts.clear();
    attempts.set(productId, tried + 1);
    checks.add(productId);
    void (async () => {
      const agencies = await enabledAgencies(db);
      const [whole, close] = await Promise.all([crop(picture, box, 0.05), crop(picture, mark, 0.4)]);
      const s = await vision.confirmSymbol(whole, close, agencies);
      if (s.legibility === "clear" && s.certifier) await addSighting(db, productId, s.certifier, s.category === "unknown" ? null : s.category);
    })().catch((err) => app.log.warn({ err: String(err) }, "symbol check failed")).finally(() => checks.delete(productId));
  }
}

