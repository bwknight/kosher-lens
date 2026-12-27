import { and, count, desc, eq, gt, gte, ilike, isNull, lt, or, sql } from "drizzle-orm";
import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { checkPassword, hashPassword, hashToken, newToken } from "../auth.js";
import { identityColumns, mergeProducts, verdictFor } from "../catalog.js";
import type { Db } from "../db/index.js";
import { adminSessions, admins, barcodes, certifiers, decisions, images, imports, products, reports, scanItems, scans, sources } from "../db/schema.js";
import type { ImageStore } from "../images.js";
import { IMPORTERS, parseCsv, preview, publish, stage } from "../importers/index.js";
import { normalizeGtin } from "../rules/gtin.js";

const COOKIE = "kl_admin";
const SESSION_DAYS = 14;
const Id = z.object({ id: z.uuid() });
const NumId = z.object({ id: z.coerce.number().int() });
const nullable = (max: number) => z.string().trim().max(max).nullish().transform((v) => v || null);

export interface AdminDeps { db: Db; store: ImageStore; secureCookies: boolean }

export async function adminRoutes(app: FastifyInstance, { db, store, secureCookies }: AdminDeps) {
  const adminIds = new WeakMap<FastifyRequest, number>();
  const cookie = { path: "/admin", httpOnly: true, sameSite: "strict" as const, secure: secureCookies };
  const dummyHash = await hashPassword(newToken());

  app.post("/login", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (req, reply) => {
    const b = z.object({ email: z.string().max(200), password: z.string().max(200) }).parse(req.body);
    const [a] = await db.select().from(admins).where(eq(admins.email, b.email.trim().toLowerCase()));
    // Always hash, so timing does not reveal which emails exist.
    const ok = await checkPassword(b.password, a?.passwordHash ?? dummyHash);
    if (!a || !ok) return reply.code(401).send({ error: "wrong_login" });
    const token = newToken();
    await db.delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()));
    await db.insert(adminSessions).values({ tokenHash: hashToken(token), adminId: a.id, expiresAt: new Date(Date.now() + SESSION_DAYS * 86_400_000) });
    return reply.setCookie(COOKIE, token, { ...cookie, maxAge: SESSION_DAYS * 86_400 }).send({ email: a.email });
  });

  await app.register(async (r) => {
    r.addHook("onRequest", async (req, reply) => {
      const token = req.cookies[COOKIE];
      const [s] = token ? await db.select().from(adminSessions).where(and(eq(adminSessions.tokenHash, hashToken(token)), gt(adminSessions.expiresAt, new Date()))) : [];
      if (!s) return reply.code(401).send({ error: "signed_out" });
      adminIds.set(req, s.adminId);
    });

    r.get("/me", async (req) => (await db.select({ email: admins.email }).from(admins).where(eq(admins.id, adminIds.get(req)!)))[0]);
    r.post("/logout", async (req, reply) => {
      await db.delete(adminSessions).where(eq(adminSessions.tokenHash, hashToken(req.cookies[COOKIE]!)));
      return reply.clearCookie(COOKIE, cookie).send({ ok: true });
    });

    r.get("/stats", async (req) => {
      const { days } = z.object({ days: z.coerce.number().int().min(1).max(365).default(30) }).parse(req.query);
      const since = new Date(); since.setUTCHours(0, 0, 0, 0); since.setUTCDate(since.getUTCDate() - days + 1);
      const inRange = gte(scans.createdAt, since);
      const day = sql<string>`to_char(${scans.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`;
      const [totals, byDay, byCountry, byVerdict, ai, top, open] = await Promise.all([
        db.select({ scans: count(), devices: sql<number>`count(distinct ${scans.deviceId})::int` }).from(scans).where(inRange),
        db.select({ day, mode: scans.mode, scans: count() }).from(scans).where(inRange).groupBy(day, scans.mode).orderBy(day),
        db.select({ country: scans.country, scans: count() }).from(scans).where(inRange).groupBy(scans.country).orderBy(desc(count())),
        db.select({ verdict: scanItems.verdict, basis: scanItems.basis, items: count() }).from(scanItems).innerJoin(scans, eq(scans.id, scanItems.scanId)).where(inRange).groupBy(scanItems.verdict, scanItems.basis),
        db.execute(sql`select purpose, model, count(*)::int calls, sum(cost_usd)::float cost, avg(millis)::int avg_ms from ai_usage where created_at >= ${since} group by 1, 2 order by cost desc`),
        db.select({ id: products.id, name: products.name, brand: products.brand, scanCount: products.scanCount }).from(products).where(eq(products.needsReview, true)).orderBy(desc(products.scanCount)).limit(10),
        db.select({ queue: count() }).from(products).where(eq(products.needsReview, true)),
      ]);
      return { since: since.toISOString().slice(0, 10), days, ...totals[0]!, queue: open[0]!.queue, byDay, byCountry, byVerdict, ai: ai.rows, topUnverified: top };
    });

    const page = z.object({ q: z.string().trim().max(100).default(""), offset: z.coerce.number().int().min(0).default(0) });
    r.get("/queue", async (req) => {
      const { offset } = page.parse(req.query);
      const where = eq(products.needsReview, true);
      const [rows, total] = await Promise.all([
        db.select().from(products).where(where).orderBy(desc(products.flagged), desc(products.scanCount), desc(products.lastSeenAt), products.id).limit(30).offset(offset),
        db.select({ n: count() }).from(products).where(where),
      ]);
      return { rows, total: total[0]!.n };
    });

    r.get("/products", async (req) => {
      const { q, offset } = page.parse(req.query);
      const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
      const gtin = normalizeGtin(q);
      const where = !q ? undefined : or(ilike(products.name, like), ilike(products.nameAlt, like), ilike(products.brand, like),
        gtin ? sql`exists (select 1 from barcodes b where b.product_id = ${products.id} and b.code = ${gtin})` : undefined);
      const [rows, total] = await Promise.all([
        db.select().from(products).where(where).orderBy(desc(products.lastSeenAt), products.id).limit(30).offset(offset),
        db.select({ n: count() }).from(products).where(where),
      ]);
      return { rows, total: total[0]!.n };
    });

    r.get("/products/:id", async (req, reply) => {
      const { id } = Id.parse(req.params);
      const [p] = await db.select().from(products).where(eq(products.id, id));
      if (!p) return reply.code(404).send({ error: "not_found" });
      const [codes, pics, history, notes, seenIn] = await Promise.all([
        db.select({ code: barcodes.code }).from(barcodes).where(eq(barcodes.productId, id)),
        db.select({ id: images.id }).from(images).where(eq(images.productId, id)).orderBy(desc(images.createdAt)).limit(12),
        db.select({ d: decisions, admin: admins.email, certifier: certifiers.name }).from(decisions).leftJoin(admins, eq(admins.id, decisions.adminId)).leftJoin(certifiers, eq(certifiers.id, decisions.certifierId)).where(eq(decisions.productId, id)).orderBy(desc(decisions.id)),
        db.select().from(reports).where(eq(reports.productId, id)).orderBy(desc(reports.id)),
        db.select({ country: scans.country, scans: count() }).from(scanItems).innerJoin(scans, eq(scans.id, scanItems.scanId)).where(eq(scanItems.productId, id)).groupBy(scans.country).orderBy(desc(count())),
      ]);
      const verdicts = await Promise.all((seenIn.length ? seenIn.map((s) => s.country) : ["IL"]).map(async (country) => ({ country, result: await verdictFor(db, p, country) })));
      return { product: p, barcodes: codes.map((c) => c.code), images: pics.map((i) => i.id), decisions: history.map((h) => ({ ...h.d, admin: h.admin, certifier: h.certifier })), reports: notes, seenIn, verdicts };
    });

    r.patch("/products/:id", async (req, reply) => {
      const { id } = Id.parse(req.params);
      const b = z.object({ name: nullable(300), nameAlt: nullable(300), brand: nullable(200), size: nullable(50) }).parse(req.body);
      const [p] = await db.update(products).set(identityColumns(b)).where(eq(products.id, id)).returning();
      return p ?? reply.code(404).send({ error: "not_found" });
    });

    r.post("/products/:id/decision", async (req, reply) => {
      const { id } = Id.parse(req.params);
      const b = z.object({ verdict: z.enum(["kosher", "not_kosher", "unverified"]), category: nullable(50), certifierId: z.number().int().nullish(), note: nullable(1000) }).parse(req.body);
      const found = await db.transaction(async (tx) => {
        const [p] = await tx.update(products).set({ needsReview: false, flagged: false }).where(eq(products.id, id)).returning({ id: products.id });
        if (p) await tx.insert(decisions).values({ productId: id, ...b, adminId: adminIds.get(req)! });
        return p;
      });
      return found ? { ok: true } : reply.code(404).send({ error: "not_found" });
    });

    r.post("/products/:id/merge", async (req, reply) => {
      const { id } = Id.parse(req.params);
      const { into } = z.object({ into: z.uuid() }).parse(req.body);
      const [decided] = await db.select({ n: count() }).from(decisions).where(eq(decisions.productId, id));
      const [target] = await db.select({ id: products.id }).from(products).where(eq(products.id, into));
      if (id === into || !target) return reply.code(400).send({ error: "bad_merge_target" });
      // Merging deletes this product, so its decision history would be lost. Keep the decided one instead.
      if (decided!.n) return reply.code(409).send({ error: "has_decisions" });
      await mergeProducts(db, id, into);
      return { ok: true };
    });

    r.get("/images/:id", async (req, reply) => {
      const { id } = Id.parse(req.params);
      const data = await store.read(id).catch(() => null);
      return data ? reply.type("image/jpeg").header("cache-control", "private, max-age=86400").send(data) : reply.code(404).send({ error: "not_found" });
    });

    r.get("/certifiers", () => db.select().from(certifiers).orderBy(certifiers.country, certifiers.name));
    const Certifier = z.object({ name: z.string().trim().min(1).max(200), country: z.string().regex(/^[A-Z]{2}$/), symbolDescription: z.string().trim().min(5).max(500), enabled: z.boolean() });
    r.post("/certifiers", async (req, reply) => {
      const b = Certifier.extend({ slug: z.string().regex(/^[a-z0-9-]{2,40}$/) }).parse(req.body);
      const [c] = await db.insert(certifiers).values(b).onConflictDoNothing().returning();
      return c ? reply.code(201).send(c) : reply.code(409).send({ error: "slug_taken" });
    });
    r.patch("/certifiers/:id", async (req, reply) => {
      const b = Certifier.partial().refine((v) => Object.keys(v).length).parse(req.body);
      const [c] = await db.update(certifiers).set(b).where(eq(certifiers.id, NumId.parse(req.params).id)).returning();
      return c ?? reply.code(404).send({ error: "not_found" });
    });

    r.get("/sources", async () => {
      const [list, history] = await Promise.all([db.select().from(sources).orderBy(sources.country, sources.name), db.select().from(imports).orderBy(desc(imports.id)).limit(200)]);
      return list.map((s) => ({ ...s, imports: history.filter((i) => i.sourceId === s.id).slice(0, 5) }));
    });
    r.post("/sources", async (req, reply) => {
      const b = z.object({ name: z.string().trim().min(2).max(200), country: z.string().regex(/^[A-Z]{2}$/), url: z.url().nullish() }).parse(req.body);
      const [s] = await db.insert(sources).values({ ...b, slug: `csv-${newToken().slice(0, 10)}`, importer: "csv" }).returning();
      return reply.code(201).send(s);
    });
    r.post("/sources/:id/import", async (req, reply) => {
      const [s] = await db.select().from(sources).where(eq(sources.id, NumId.parse(req.params).id));
      if (!s) return reply.code(404).send({ error: "not_found" });
      try {
        if (s.importer !== "csv") return { importId: await stage(db, s.id, await IMPORTERS[s.importer]!()) };
        const b = z.object({ csv: z.string().min(1), sourceDate: z.iso.date() }).parse(req.body);
        return { importId: await stage(db, s.id, { ...parseCsv(b.csv), sourceDate: b.sourceDate }) };
      } catch (err) {
        if (err instanceof z.ZodError) throw err;
        req.log.error({ err }, "import failed");
        return reply.code(502).send({ error: "import_failed", detail: err instanceof Error ? err.message : "unknown" });
      }
    });
    r.get("/imports/:id", async (req, reply) => (await preview(db, NumId.parse(req.params).id)) ?? reply.code(404).send({ error: "not_found" }));
    r.post("/imports/:id/publish", async (req, reply) => (await publish(db, NumId.parse(req.params).id)) ? { ok: true } : reply.code(409).send({ error: "not_pending" }));
    r.post("/imports/:id/reject", async (req, reply) => {
      const [i] = await db.update(imports).set({ status: "rejected" }).where(and(eq(imports.id, NumId.parse(req.params).id), eq(imports.status, "pending"))).returning();
      if (!i) return reply.code(409).send({ error: "not_pending" });
      await db.execute(sql`delete from listings where import_id = ${i.id}`);
      return { ok: true };
    });

    r.get("/reports", () => db.select({ report: reports, product: { id: products.id, name: products.name, brand: products.brand } }).from(reports).innerJoin(products, eq(products.id, reports.productId)).where(isNull(reports.resolvedAt)).orderBy(desc(reports.id)).limit(100));
    r.post("/reports/:id/resolve", async (req) => {
      await db.update(reports).set({ resolvedAt: new Date() }).where(eq(reports.id, NumId.parse(req.params).id));
      return { ok: true };
    });
  });
}
