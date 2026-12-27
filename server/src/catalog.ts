import { and, arrayOverlaps, desc, eq, inArray, isNull, notExists, or, sql } from "drizzle-orm";
import type { Db } from "./db/index.js";
import { barcodes, certifiers, decisions, imports, listings, products, scanItems, scans, sources, symbolSightings } from "./db/schema.js";
import { identityKey, matchNames, sizeKey, tokens } from "./rules/match.js";
import type { ListingEvidence, Result } from "./rules/types.js";
import { decide } from "./rules/verdict.js";

export type Product = typeof products.$inferSelect;
export interface Identity { name: string | null; nameAlt: string | null; brand: string | null; size: string | null }

export const identityColumns = (i: Identity) => ({
  ...i,
  identityKey: identityKey(i.brand, i.name),
  sizeKey: sizeKey(i.size, i.name, i.nameAlt),
  tokens: tokens(i.brand, i.name, i.nameAlt),
});

export async function productByBarcode(db: Db, code: string): Promise<Product | null> {
  const [row] = await db.select({ p: products }).from(barcodes).innerJoin(products, eq(products.id, barcodes.productId)).where(eq(barcodes.code, code));
  return row?.p ?? null;
}

/** Finds a product by its printed name. An unknown size matches only when a single product fits. */
export async function productByIdentity(db: Db, i: Identity): Promise<Product | null> {
  const key = identityKey(i.brand, i.name);
  if (!key) return null;
  const size = sizeKey(i.size, i.name, i.nameAlt);
  const rows = await db.select().from(products).where(eq(products.identityKey, key)).orderBy(desc(products.scanCount)).limit(20);
  if (size) {
    const exact = rows.find((r) => r.sizeKey === size);
    if (exact || rows.length !== 1 || rows[0]!.sizeKey) return exact ?? null;
    // The only match was seen before without a size. Fill it in, unless a verdict already rests on it.
    const [adopted] = await db.update(products).set({ size: i.size, sizeKey: size }).where(and(
      eq(products.id, rows[0]!.id), isNull(products.sizeKey),
      notExists(db.select().from(decisions).where(eq(decisions.productId, products.id))),
      notExists(db.select().from(symbolSightings).where(eq(symbolSightings.productId, products.id))),
    )).returning();
    return adopted ?? null;
  }
  return rows.find((r) => !r.sizeKey) ?? (rows.length === 1 ? rows[0]! : null);
}

export async function createProduct(db: Db, i: Identity, origin: string, extra: Partial<typeof products.$inferInsert> = {}, code?: string): Promise<Product> {
  return db.transaction(async (tx) => {
    const [p] = await tx.insert(products).values({ ...identityColumns(i), origin, ...extra }).returning();
    if (code) {
      const linked = await tx.insert(barcodes).values({ code, productId: p!.id }).onConflictDoNothing().returning();
      if (!linked.length) {
        // Another request added this barcode first. Use its product.
        const [other] = await tx.select({ p: products }).from(barcodes).innerJoin(products, eq(products.id, barcodes.productId)).where(eq(barcodes.code, code));
        await tx.delete(products).where(eq(products.id, p!.id));
        return other!.p;
      }
    }
    return p!;
  });
}

/** Collects all evidence for one product as seen from the shopper's country, then applies the rules. */
export async function verdictFor(db: Db, product: Product, country: string, now = new Date()): Promise<Result> {
  const codes = (await db.select({ code: barcodes.code }).from(barcodes).where(eq(barcodes.productId, product.id))).map((b) => b.code);
  const byName = product.brand && product.tokens.length ? arrayOverlaps(listings.tokens, product.tokens) : undefined;
  const byCode = codes.length ? inArray(listings.barcode, codes) : undefined;
  const shared = sql<number>`cardinality(array(select unnest(${listings.tokens}) intersect select unnest(${sql.param(product.tokens, products.tokens)}::text[])))`;

  const [decisionRows, symbolRows, listingRows] = await Promise.all([
    db.select({ d: decisions, certifier: certifiers.name }).from(decisions).leftJoin(certifiers, eq(certifiers.id, decisions.certifierId))
      .where(eq(decisions.productId, product.id)).orderBy(desc(decisions.id)).limit(1),
    db.select({ s: symbolSightings, c: certifiers }).from(symbolSightings).innerJoin(certifiers, eq(certifiers.id, symbolSightings.certifierId))
      .where(eq(symbolSightings.productId, product.id)).orderBy(desc(symbolSightings.createdAt)),
    byName || byCode
      ? db.select({ l: listings, source: sources.name, sourceDate: imports.sourceDate }).from(listings)
          .innerJoin(imports, eq(imports.id, listings.importId)).innerJoin(sources, eq(sources.id, imports.sourceId))
          .where(and(eq(imports.status, "published"), eq(sources.country, country), or(byCode, byName)))
          .orderBy(...(byCode ? [desc(sql`coalesce(${byCode}, false)`)] : []), desc(shared)).limit(200)
      : [],
  ]);

  const strict: ListingEvidence[] = [];
  const near = new Set<string>();
  for (const { l, source, sourceDate } of listingRows) {
    const level = l.barcode && codes.includes(l.barcode) ? "strict" : matchNames(product, l);
    if (level === "strict") strict.push({ ...l, source, sourceDate });
    else if (level === "near" && near.size < 3) near.add(`${l.nameAlt ?? l.name} (${source})`);
  }
  const d = decisionRows[0];
  return decide({
    decision: d ? { verdict: d.d.verdict, category: d.d.category, certifier: d.certifier, note: d.d.note, date: d.d.createdAt } : null,
    listings: strict,
    symbols: symbolRows.map(({ s, c }) => ({ certifier: c.name, enabled: c.enabled, category: s.category, date: s.createdAt })),
    concerns: product.findings?.concerns ?? [],
    nearMatches: [...near],
  }, now);
}

export async function addSighting(db: Db, productId: string, slug: string, category: string | null): Promise<void> {
  const [c] = await db.select({ id: certifiers.id }).from(certifiers).where(eq(certifiers.slug, slug));
  if (!c) return; // The model named an agency that is not on our list.
  await db.insert(symbolSightings).values({ productId, certifierId: c.id, category })
    .onConflictDoUpdate({ target: [symbolSightings.productId, symbolSightings.certifierId], set: { category, createdAt: new Date() } });
}

export interface ScanContext { scanId: string; deviceId: string; mode: "barcode" | "photo" | "live"; country: string }

export async function startScan(db: Db, s: ScanContext): Promise<boolean> {
  await db.insert(scans).values({ id: s.scanId, deviceId: s.deviceId, mode: s.mode, country: s.country }).onConflictDoNothing();
  const [row] = await db.select({ deviceId: scans.deviceId }).from(scans).where(eq(scans.id, s.scanId));
  return row?.deviceId === s.deviceId;
}

/** Counts a product once per scan session and puts unverified products in the review queue. */
export async function recordItem(db: Db, scanId: string, productId: string, r: Result): Promise<void> {
  const [row] = await db.insert(scanItems).values({ scanId, productId, verdict: r.verdict, basis: r.basis })
    .onConflictDoUpdate({ target: [scanItems.scanId, scanItems.productId], set: { verdict: r.verdict, basis: r.basis } })
    .returning({ isNew: sql<boolean>`xmax = 0` });
  await db.update(products).set({
    lastSeenAt: new Date(),
    // A listing settles the question in one country only, so it never takes a product out of the queue.
    // Flags stay until an admin decides.
    ...(r.verdict === "unverified" && r.basis !== "admin" ? { needsReview: true } : r.basis === "symbol" ? { needsReview: sql`${products.flagged}` } : {}),
    ...(r.basis === "conflict" ? { flagged: true } : {}),
    ...(row!.isNew ? { scanCount: sql`${products.scanCount} + 1` } : {}),
  }).where(eq(products.id, productId));
}

export const enabledAgencies = (db: Db) =>
  db.select({ slug: certifiers.slug, name: certifiers.name, symbolDescription: certifiers.symbolDescription }).from(certifiers).where(eq(certifiers.enabled, true)).orderBy(certifiers.id);

/** Moves everything from one product onto another, then removes the first. */
export async function mergeProducts(db: Db, fromId: string, intoId: string): Promise<void> {
  await db.transaction(async (tx) => {
    await tx.update(barcodes).set({ productId: intoId }).where(eq(barcodes.productId, fromId));
    // These have one row per pair, so rows that would collide are left behind and removed with the product.
    await tx.execute(sql`update scan_items a set product_id = ${intoId} where product_id = ${fromId} and not exists (select 1 from scan_items b where b.scan_id = a.scan_id and b.product_id = ${intoId})`);
    await tx.execute(sql`update symbol_sightings a set product_id = ${intoId} where product_id = ${fromId} and not exists (select 1 from symbol_sightings b where b.certifier_id = a.certifier_id and b.product_id = ${intoId})`);
    await tx.execute(sql`update images set product_id = ${intoId} where product_id = ${fromId}`);
    await tx.execute(sql`update reports set product_id = ${intoId} where product_id = ${fromId}`);
    await tx.execute(sql`update products t set
      scan_count = (select count(*) from scan_items where product_id = t.id),
      image_id = coalesce(t.image_id, f.image_id), findings = coalesce(t.findings, f.findings)
      from products f where t.id = ${intoId} and f.id = ${fromId}`);
    await tx.delete(products).where(eq(products.id, fromId));
  });
}

