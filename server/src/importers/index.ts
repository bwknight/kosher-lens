import { parse } from "csv-parse/sync";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/index.js";
import { imports, listings, sources } from "../db/schema.js";
import { normalizeGtin } from "../rules/gtin.js";
import { tokens } from "../rules/match.js";

export interface Row {
  barcode: string | null; name: string; nameAlt: string | null; brand: string | null; size: string | null;
  status: "kosher" | "not_kosher"; certifier: string | null; category: string | null; conditions: string | null;
  lotRestricted: boolean; expiresAt: string | null;
}
export interface Batch { rows: Row[]; skipped: number; sourceDate: string | null }

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);

async function getJson(url: string): Promise<any> {
  const res = await fetch(url, { headers: { "User-Agent": "KosherLens/1.0" }, signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`The source returned HTTP ${res.status}`);
  return res.json();
}

// ---- Israel: Chief Rabbinate register of approved imports ----

const isoDate = (v: unknown) => {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(str(v) ?? "");
  return m ? `${m[3]}-${m[2]}-${m[1]}` : null;
};

export function parseRabbinate(records: Record<string, unknown>[]): Omit<Batch, "sourceDate"> {
  const rows: Row[] = [];
  for (const r of records) {
    const name = str(r.name4), expiresAt = isoDate(r.name8), traits = str(r.name10) ?? "";
    // A few published rows have shifted columns. Without a valid expiry the row cannot be trusted.
    if (!name || !expiresAt || !isoDate(r.name9)) continue;
    // Lot codes, serial ranges and production or best-before dates limit approval to certain packs.
    const lots = [r.name11, r.name12, r.name14, r.name15].map(str).filter(Boolean);
    rows.push({
      barcode: null, name, nameAlt: str(r.name5), brand: str(r.name6), size: null, status: "kosher", certifier: str(r.name3),
      category: [/חלבי/.test(traits) && "dairy", /בשרי/.test(traits) && "meat", /פרווה/.test(traits) && "pareve", /כשר לפסח/.test(traits) && (/קטניות/.test(traits) ? "passover-kitniyot" : "passover")].filter(Boolean).join(",") || null,
      conditions: [str(r.description), lots.length ? `אצוות / תאריכים: ${lots.join(", ")}` : null].filter(Boolean).join(" | ") || null,
      lotRestricted: lots.length > 0, expiresAt,
    });
  }
  return { rows, skipped: records.length - rows.length };
}

async function fetchRabbinate(): Promise<Batch> {
  const api = "https://data.gov.il/api/3/action";
  const resource = (await getJson(`${api}/package_show?id=mazon`)).result.resources.find((r: any) => r.datastore_active);
  if (!resource) throw new Error("The register no longer offers a data table");
  const records: Record<string, unknown>[] = [];
  for (let total = 1; records.length < total;) {
    const page = (await getJson(`${api}/datastore_search?resource_id=${resource.id}&limit=16000&offset=${records.length}&sort=_id`)).result;
    if (!page.records.length) break;
    records.push(...page.records);
    total = page.total;
  }
  return { ...parseRabbinate(records), sourceDate: String(resource.last_modified ?? "").slice(0, 10) || null };
}

// ---- Italy: Italian Rabbinical Assembly list, published by the Bologna community ----

const Italian = z.object({
  marca: z.string(), nome: z.string().min(1), formato: z.string().default(""), hekhsher: z.string().default(""), stato: z.string().default(""),
  note: z.string().default(""), simbolo: z.boolean().optional(), codici: z.array(z.string()).optional(),
});

export function parseItaly(records: unknown[]): Omit<Batch, "sourceDate"> {
  const rows: Row[] = [];
  let skipped = 0;
  for (const record of records) {
    const p = Italian.safeParse(record);
    if (!p.success) { skipped++; continue; }
    const r = p.data;
    const allSizes = /tutti i formati/i.test(r.formato);
    const base: Omit<Row, "barcode"> = {
      name: r.nome, nameAlt: null, brand: str(r.marca), size: allSizes ? null : str(r.formato), status: "kosher",
      certifier: str(r.hekhsher),
      category: r.stato === "L" ? "dairy" : r.stato === "P" ? "pareve" : r.stato === "P Pesce" ? "fish" : null,
      conditions: [r.simbolo ? `Solo con il simbolo ${r.hekhsher || "dell'ente certificatore"} sulla confezione` : null, str(r.note)].filter(Boolean).join(". ") || null,
      // Notes naming a lot, a plant or a country of production describe a condition a scan cannot check.
      lotRestricted: /lotto|stabilimento|prodott[oaie] (in|a|da|negli|nel)\b|\bsolo\b|\bnon\b/i.test(r.note), expiresAt: null,
    };
    const codes = (r.codici ?? []).map((c) => normalizeGtin(c)).filter((c) => c !== null);
    for (const barcode of codes.length ? codes : [null]) rows.push({ ...base, barcode });
  }
  return { rows, skipped };
}

async function fetchItaly(): Promise<Batch> {
  const d = await getJson("https://www.comunitaebraicabologna.it/images/kasher/5786/kasher.json");
  return { ...parseItaly(d.prodotti), sourceDate: z.iso.date().parse(d.costruita) };
}

export const IMPORTERS: Record<string, () => Promise<Batch>> = { "il-rabbinate": fetchRabbinate, "it-ari": fetchItaly };

// ---- CSV upload, for lists you have permission to use ----

export function parseCsv(input: string): Omit<Batch, "sourceDate"> {
  const records = parse(input, { columns: (h: string[]) => h.map((c) => c.trim().toLowerCase()), bom: true, skip_empty_lines: true, trim: true, relax_column_count: true }) as Record<string, string>[];
  if (!records.length || !("name" in records[0]!)) throw new Error("The CSV needs a header row with at least a name column");
  const rows: Row[] = [];
  for (const r of records) {
    const status = (r.status || "kosher").toLowerCase().replace(/[\s-]+/g, "_");
    const barcode = r.barcode ? normalizeGtin(r.barcode) : null;
    const expires = r.expires_at || null;
    const bad = !r.name || (status !== "kosher" && status !== "not_kosher") || (r.barcode && !barcode) || (expires && !z.iso.date().safeParse(expires).success);
    if (bad) continue;
    rows.push({
      barcode, name: r.name!, nameAlt: str(r.name_alt), brand: str(r.brand), size: str(r.size), status: status as Row["status"], certifier: str(r.certifier),
      category: str(r.category), conditions: str(r.conditions), lotRestricted: /^(1|true|yes)$/i.test(r.lot_restricted ?? ""), expiresAt: expires,
    });
  }
  return { rows, skipped: records.length - rows.length };
}

// ---- Staging, preview and publishing ----

export async function stage(db: Db, sourceId: number, batch: Batch): Promise<number> {
  if (!batch.rows.length) throw new Error("No usable rows were found, so nothing was imported");
  return db.transaction(async (tx) => {
    await tx.delete(imports).where(and(eq(imports.sourceId, sourceId), eq(imports.status, "pending")));
    const [imp] = await tx.insert(imports).values({ sourceId, status: "pending", sourceDate: batch.sourceDate, rowCount: batch.rows.length, skipped: batch.skipped }).returning();
    for (let i = 0; i < batch.rows.length; i += 1000) {
      await tx.insert(listings).values(batch.rows.slice(i, i + 1000).map((r) => ({ ...r, importId: imp!.id, tokens: tokens(r.brand, r.name, r.nameAlt) })));
    }
    return imp!.id;
  });
}

/** Compares a staged import with the live one. */
export async function preview(db: Db, importId: number) {
  const [imp] = await db.select({ imp: imports, source: sources }).from(imports).innerJoin(sources, eq(sources.id, imports.sourceId)).where(eq(imports.id, importId));
  if (!imp) return null;
  const [live] = await db.select().from(imports).where(and(eq(imports.sourceId, imp.imp.sourceId), eq(imports.status, "published")));
  const columns = sql`name, coalesce(name_alt,'') name_alt, coalesce(brand,'') brand, coalesce(size,'') size, coalesce(barcode,'') barcode, status, coalesce(certifier,'') certifier, coalesce(category,'') category, coalesce(conditions,'') conditions, lot_restricted, expires_at`;
  const side = (a: number, b: number) => sql`(select ${columns} from listings where import_id = ${a} except select ${columns} from listings where import_id = ${b})`;
  const diff = async (a: number, b: number) => {
    const [count, sample] = await Promise.all([
      db.execute<{ n: number }>(sql`select count(*)::int n from ${side(a, b)} d`),
      db.execute(sql`select * from ${side(a, b)} d order by name limit 50`),
    ]);
    return { count: count.rows[0]!.n, sample: sample.rows };
  };
  const liveId = live?.id ?? 0;
  const [added, removed, restricted] = await Promise.all([
    diff(importId, liveId), diff(liveId, importId),
    db.execute<{ n: number }>(sql`select count(*)::int n from listings where import_id = ${importId} and lot_restricted`),
  ]);
  return { import: imp.imp, source: imp.source, live: live ?? null, added, removed, lotRestricted: restricted.rows[0]!.n };
}

export async function publish(db: Db, importId: number): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [imp] = await tx.select().from(imports).where(and(eq(imports.id, importId), eq(imports.status, "pending"))).for("update");
    if (!imp) return false;
    // Old rows are no longer consulted, so only the import record is kept.
    const old = await tx.update(imports).set({ status: "superseded" }).where(and(eq(imports.sourceId, imp.sourceId), eq(imports.status, "published"))).returning({ id: imports.id });
    for (const o of old) await tx.delete(listings).where(eq(listings.importId, o.id));
    await tx.update(imports).set({ status: "published" }).where(eq(imports.id, importId));
    return true;
  });
}
