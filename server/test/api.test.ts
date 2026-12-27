import type { FastifyInstance } from "fastify";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import pg from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { VisionUnavailable, type FrameReading, type PhotoReading, type SymbolReading, type Vision } from "../src/ai/vision.js";
import { openDb, type Db } from "../src/db/index.js";
import { ImageStore } from "../src/images.js";
import type { OffProduct } from "../src/openfoodfacts.js";
import { buildServer, ensureAdmin } from "../src/server.js";

const url = process.env.TEST_DATABASE_URL ?? "postgres://kosher@127.0.0.1:54329/kosher_test";
const BAMBA = "7290000066318";
let db: Db;
let app: FastifyInstance, close: () => Promise<unknown>, dir: string, jpeg: Buffer, token: string, cookie: string;

// Stand-ins for the AI and Open Food Facts. Each test sets what they return.
let photo: PhotoReading | Error, frame: FrameReading | Error, confirm: SymbolReading | Error, off: OffProduct | null | Error;
let confirmCalls = 0;
const give = async <T>(v: T | Error): Promise<T> => { if (v instanceof Error) throw v; return v; };
const vision: Vision = { readPhoto: () => give(photo), readFrame: () => give(frame), confirmSymbol: () => { confirmCalls++; return give(confirm); } };

const reading = (o: Partial<PhotoReading> = {}): PhotoReading => ({ brand: "Osem", name: "Bamba", nameEnglish: null, size: "80 g", barcode: null, ingredients: null, symbols: [], concerns: [], symbolSideVisible: true, summary: "A snack.", ...o });
const clear = { certifier: "ou", description: "OU", legibility: "clear" as const, category: "pareve" as const };

beforeAll(async () => {
  if (!/_test$/.test(new URL(url).pathname)) throw new Error("Refusing to reset a database whose name does not end in _test");
  const c = new pg.Client(url); await c.connect();
  await c.query("drop schema if exists drizzle cascade; drop schema public cascade; create schema public"); await c.end();
  const opened = await openDb(url); close = opened.close; db = opened.db;
  dir = await mkdtemp(join(tmpdir(), "kl-"));
  app = await buildServer({ db: opened.db, vision, lookup: () => give(off), store: new ImageStore(dir) }, { production: false, logger: false });
  await ensureAdmin(opened.db, { ADMIN_EMAIL: "Boss@example.com", ADMIN_PASSWORD: "correct horse battery" });
  jpeg = await sharp({ create: { width: 800, height: 600, channels: 3, background: "#777" } }).jpeg().toBuffer();
  const login = await app.inject({ method: "POST", url: "/admin/api/login", payload: { email: "boss@example.com", password: "correct horse battery" } });
  cookie = String(login.headers["set-cookie"]).split(";")[0]!;
});
afterAll(async () => { await app?.close(); await close?.(); if (dir) await rm(dir, { recursive: true }); });
let shopper = 0;
const newDevice = async () => (await app.inject({ method: "POST", url: "/v1/devices", remoteAddress: `10.0.0.${++shopper}` })).json().token as string;
beforeEach(async () => { token = await newDevice(); photo = reading(); frame = { products: [] }; confirm = { certifier: "ou", legibility: "clear", category: "pareve" }; off = null; confirmCalls = 0; });

const get = (path: string) => app.inject({ url: `/v1${path}`, headers: { authorization: `Bearer ${token}` } });
const admin = (method: "GET" | "POST" | "PATCH", path: string, payload?: object) => app.inject({ method, url: `/admin/api${path}`, headers: { cookie }, ...(payload ? { payload } : {}) });
async function upload(path: string, fields: Record<string, string> = {}, body: Buffer = jpeg) {
  const form = new FormData();
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  form.append("photo", new Blob([new Uint8Array(body)], { type: "image/jpeg" }), "p.jpg");
  const r = new Response(form);
  return app.inject({ method: "POST", url: `/v1${path}`, headers: { authorization: `Bearer ${token}`, "content-type": r.headers.get("content-type")! }, payload: Buffer.from(await r.arrayBuffer()) });
}

it("needs a device token and an admin session", async () => {
  expect((await app.inject({ url: `/v1/barcode/${BAMBA}?country=IL` })).statusCode).toBe(401);
  expect((await app.inject({ url: "/admin/api/stats" })).statusCode).toBe(401);
  expect((await app.inject({ url: "/admin/api/queue", headers: { cookie: "kl_admin=nope" } })).statusCode).toBe(401);
  expect((await app.inject({ method: "POST", url: "/admin/api/login", payload: { email: "boss@example.com", password: "wrong" } })).statusCode).toBe(401);
});

it("rejects bad and in-store barcodes", async () => {
  expect((await get("/barcode/7290000066319?country=IL")).json().error).toBe("invalid_barcode");
  expect((await get("/barcode/2012345678903?country=IL")).json().error).toBe("store_barcode");
  expect((await get(`/barcode/${BAMBA}?country=israel`)).statusCode).toBe(400);
});

it("goes from unverified, through the queue, to kosher", async () => {
  off = { name: "במבה", nameAlt: "Bamba", brand: "אסם", size: "80 g", ingredients: "בוטנים" };
  const scan = randomUUID();
  const first = (await get(`/barcode/${BAMBA}?country=IL&scan=${scan}`)).json();
  expect(first.result).toMatchObject({ verdict: "unverified", reason: "no_evidence" });
  await get(`/barcode/${BAMBA}?country=IL&scan=${scan}`);
  const row = (await admin("GET", "/queue")).json().rows.find((p: any) => p.id === first.product.id);
  expect(row.scanCount).toBe(1); // the same scan session counts once
  expect((await admin("POST", `/products/${row.id}/decision`, { verdict: "kosher", category: "pareve", note: "Checked" })).statusCode).toBe(200);
  expect((await admin("GET", "/queue")).json().rows.some((p: any) => p.id === row.id)).toBe(false);
  expect((await get(`/barcode/${BAMBA}?country=IL`)).json().result).toMatchObject({ verdict: "kosher", basis: "admin", conditions: "Checked" });
  expect((await admin("GET", `/products/${row.id}`)).json().decisions[0].admin).toBe("boss@example.com");
});

it("still answers when the product lookup is down", async () => {
  off = new Error("offline");
  const r = await get("/barcode/036000291452?country=US");
  expect(r.statusCode).toBe(200); expect(r.json()).toMatchObject({ product: { name: null }, result: { verdict: "unverified" } });
});

it("accepts a clear agency symbol on a photo and nothing weaker", async () => {
  const tryWith = async (name: string, symbol: object) => {
    photo = reading({ name, symbols: [{ ...clear, ...symbol }] });
    return (await upload("/photo", { country: "US" })).json().result;
  };
  expect(await tryWith("Clear", {})).toMatchObject({ verdict: "kosher", basis: "symbol" });
  expect((await tryWith("Partial", { legibility: "partial" })).verdict).toBe("unverified");
  expect((await tryWith("Plain K", { certifier: null, description: "K" })).verdict).toBe("unverified");
  expect((await tryWith("Invented", { certifier: "made-up" })).verdict).toBe("unverified");
});

it("applies turning an agency off right away", async () => {
  photo = reading({ name: "Toggle", symbols: [clear] });
  const { product } = (await upload("/photo", { country: "US" })).json();
  const ou = (await admin("GET", "/certifiers")).json().find((c: any) => c.slug === "ou");
  await admin("PATCH", `/certifiers/${ou.id}`, { enabled: false });
  expect((await get(`/products/${product.id}?country=US`)).json().result.verdict).toBe("unverified");
  await admin("PATCH", `/certifiers/${ou.id}`, { enabled: true });
  expect((await get(`/products/${product.id}?country=US`)).json().result.verdict).toBe("kosher");
});

it("does not let a photo turn an unrelated barcode green", async () => {
  const code = "4006381333931";
  const before = (await get(`/barcode/${code}?country=US`)).json();
  photo = reading({ name: "Certified thing", symbols: [clear] });
  const shot = (await upload("/photo", { country: "US", barcode: code })).json();
  expect(shot.result.verdict).toBe("kosher"); expect(shot.product.id).not.toBe(before.product.id);
  expect((await get(`/barcode/${code}?country=US`)).json().result.verdict).toBe("unverified");
});

it("links a barcode that the AI read on the pack", async () => {
  photo = reading({ name: "Readable code", barcode: "5 901234 123457", symbols: [clear] });
  const shot = (await upload("/photo", { country: "GB" })).json();
  expect((await get("/barcode/5901234123457?country=GB")).json()).toMatchObject({ product: { id: shot.product.id }, result: { verdict: "kosher" } });
});

it("reports AI outages, and unreadable pictures, clearly", async () => {
  photo = new VisionUnavailable("budget");
  const r = await upload("/photo", { country: "US" }); expect(r.statusCode).toBe(503); expect(r.json().error).toBe("ai_budget_reached");
  expect((await upload("/photo", { country: "US" }, Buffer.from("not an image"))).json().error).toBe("bad_image");
});

const box = { x: 80, y: 60, width: 200, height: 300 };
const shelf = (name: string | null, symbol: "clear" | "partial" | null = null) => ({ box, brand: "Osem", name, nameEnglish: null, size: null, nameLegibility: "clear" as const, symbol: symbol && { certifier: "ou", legibility: symbol, box: { x: 100, y: 300, width: 20, height: 20 } } });

it("keeps a live badge amber until the symbol is confirmed", async () => {
  const path = `/live/frame?country=US&scan=${randomUUID()}`;
  frame = { products: [shelf("Shelf item", "clear"), shelf(null)] };
  const first = (await upload(path)).json().items;
  expect(first).toHaveLength(1);
  expect(first[0]).toMatchObject({ checking: true, result: { verdict: "unverified" }, box: { x: 0.1, y: 0.1, width: 0.25, height: 0.5 } });
  await expect.poll(async () => (await get(`/products/${first[0].product.id}?country=US`)).json().result.verdict).toBe("kosher");
  expect((await upload(path)).json().items[0].result.verdict).toBe("kosher");
  expect(confirmCalls).toBe(1);
});

it("leaves a live badge amber when confirmation disagrees or fails", async () => {
  const path = `/live/frame?country=US&scan=${randomUUID()}`;
  for (const answer of [{ certifier: null, legibility: "unclear", category: "unknown" } as SymbolReading, new VisionUnavailable("failed")]) {
    confirm = answer; frame = { products: [shelf(`Doubtful ${confirmCalls}`, "clear")] };
    const [item] = (await upload(path)).json().items;
    await expect.poll(async () => (await get(`/products/${item.product.id}?country=US`)).json().checking).toBe(false);
    expect((await get(`/products/${item.product.id}?country=US`)).json().result.verdict).toBe("unverified");
  }
});

it("does not let one device write to another's scan", async () => {
  const scan = randomUUID(); await upload(`/live/frame?country=US&scan=${scan}`);
  const mine = token; token = await newDevice();
  expect((await upload(`/live/frame?country=US&scan=${scan}`)).statusCode).toBe(403);
  token = mine;
});

it("stages, previews and publishes a list for its own country only", async () => {
  const src = (await admin("POST", "/sources", { name: "UK list", country: "GB" })).json();
  const load = async (csv: string) => (await admin("POST", `/sources/${src.id}/import`, { csv, sourceDate: "2026-12-01" })).json().importId;
  const id = await load("name,brand,barcode,status\nOat Biscuit,Hobs,5000168001142,kosher\nPork Pie,Hobs,,not_kosher\n");
  const q = async (c: string) => (await get(`/barcode/5000168001142?country=${c}`)).json().result;
  expect((await q("GB")).verdict).toBe("unverified"); // staged only
  expect((await admin("GET", `/imports/${id}`)).json()).toMatchObject({ added: { count: 2 }, removed: { count: 0 } });
  await admin("POST", `/imports/${id}/publish`);
  expect(await q("GB")).toMatchObject({ verdict: "kosher", basis: "listing", source: "UK list" });
  expect((await q("FR")).verdict).toBe("unverified");
  photo = reading({ brand: "Hobs", name: "Pork Pie", size: "300 g" });
  expect((await upload("/photo", { country: "GB" })).json().result.verdict).toBe("not_kosher");
  const next = await load("name,brand,barcode,status\nPork Pie,Hobs,,not_kosher\n");
  expect((await admin("GET", `/imports/${next}`)).json()).toMatchObject({ added: { count: 0 }, removed: { count: 1 } });
  await admin("POST", `/imports/${next}/publish`);
  expect((await q("GB")).verdict).toBe("unverified");
});

it("matches a listing by Hebrew name", async () => {
  const src = (await admin("POST", "/sources", { name: "IL list", country: "IL" })).json();
  const { importId } = (await admin("POST", `/sources/${src.id}/import`, { csv: "name,brand,size\nקפה נמס אינטנס,ג'ייקובס,190 גרם\n", sourceDate: "2026-12-01" })).json();
  await admin("POST", `/imports/${importId}/publish`);
  photo = reading({ brand: "ג׳ייקובס", name: "קפה נמס אינטנס", size: "190 ג'" });
  expect((await upload("/photo", { country: "IL" })).json().result).toMatchObject({ verdict: "kosher", basis: "listing" });
  photo = reading({ brand: "ג׳ייקובס", name: "קפה נמס אינטנס", size: "95 ג'" });
  expect((await upload("/photo", { country: "IL" })).json().result).toMatchObject({ verdict: "unverified", nearMatches: [expect.stringContaining("קפה")] });
});

it("queues reports, merges duplicates and shows statistics", async () => {
  photo = reading({ name: "Dup one" }); const a = (await upload("/photo", { country: "US" })).json().product;
  photo = reading({ name: "Dup two" }); const b = (await upload("/photo", { country: "US" })).json().product;
  expect((await app.inject({ method: "POST", url: "/v1/reports", headers: { authorization: `Bearer ${token}` }, payload: { productId: a.id, message: "Wrong" } })).statusCode).toBe(201);
  expect((await admin("GET", "/reports")).json()).toHaveLength(1);
  expect((await admin("POST", `/products/${a.id}/merge`, { into: b.id })).statusCode).toBe(200);
  expect((await get(`/products/${a.id}?country=US`)).statusCode).toBe(404);
  const merged = (await admin("GET", `/products/${b.id}`)).json();
  expect(merged.product.scanCount).toBe(2); expect(merged.reports).toHaveLength(1); expect(merged.images).toHaveLength(2);
  expect((await admin("GET", `/images/${merged.images[0]}`)).headers["content-type"]).toBe("image/jpeg");
  const stats = (await admin("GET", "/stats?days=7")).json();
  expect(stats.devices).toBeGreaterThan(0); expect(stats.byDay.length).toBeGreaterThan(0); expect(stats.queue).toBeGreaterThan(0);
});

it("keeps a product queued when it is listed in only one country, or reported", async () => {
  const src = (await admin("POST", "/sources", { name: "One country", country: "IT" })).json();
  const { importId } = (await admin("POST", `/sources/${src.id}/import`, { csv: "name,barcode\nCedrata,8005613000005\n", sourceDate: "2026-12-01" })).json();
  await admin("POST", `/imports/${importId}/publish`);
  const scan = async (c: string) => (await get(`/barcode/8005613000005?country=${c}`)).json();
  const queued = async (id: string) => (await admin("GET", `/products/${id}`)).json().product.needsReview;
  const { product } = await scan("US");
  expect((await scan("IT")).result.verdict).toBe("kosher"); expect(await queued(product.id)).toBe(true);
  photo = reading({ name: "Reported", symbols: [clear] });
  const shot = (await upload("/photo", { country: "US" })).json().product;
  expect(await queued(shot.id)).toBe(false);
  await app.inject({ method: "POST", url: "/v1/reports", headers: { authorization: `Bearer ${token}` }, payload: { productId: shot.id, message: "Symbol is fake" } });
  await upload("/photo", { country: "US" });
  expect(await queued(shot.id)).toBe(true);
});

it("limits photos per device, not per network", async () => {
  const codes = [];
  for (let i = 0; i < 11; i++) codes.push((await upload("/photo", { country: "US" })).statusCode);
  expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true); expect(codes[10]).toBe(429);
  token = await newDevice(); expect((await upload("/photo", { country: "US" })).statusCode).toBe(200);
});

it("limits login attempts", async () => {
  const codes = [];
  for (let i = 0; i < 6; i++) codes.push((await app.inject({ method: "POST", url: "/admin/api/login", payload: { email: "x@example.com", password: "nope" } })).statusCode);
  expect(codes).toContain(429);
});

it("limits logins by visitor address behind Railway's edge", async () => {
  const live = await buildServer({ db, vision, lookup: () => give(off), store: new ImageStore(dir) }, { production: true, logger: false });
  const login = async (visitor: string, edge: string) => (await live.inject({ method: "POST", url: "/admin/api/login", remoteAddress: edge, headers: { "x-real-ip": visitor }, payload: { email: "x@example.com", password: "nope" } })).statusCode;
  for (let i = 0; i < 5; i++) expect(await login("203.0.113.5", `100.64.0.${i}`)).toBe(401);
  expect(await login("203.0.113.5", "100.64.0.99")).toBe(429);
  expect(await login("203.0.113.6", "100.64.0.99")).toBe(401);
  await live.close();
});

it("carries a photo result over to live mode, but never to another variety", async () => {
  const box = { x: 20, y: 20, width: 300, height: 400 };
  const seen = (name: string, size: string | null) => ({ box, brand: "General Mills", name, nameEnglish: null, size, nameLegibility: "clear" as const, symbol: null });
  const live = async (name: string, size: string | null) => { frame = { products: [seen(name, size)] }; return (await upload(`/live/frame?country=US&scan=${randomUUID()}`)).json().items[0]; };
  // Seen on a shelf first, with no readable size, then photographed.
  const first = await live("Cheerios", null);
  expect(first.result.verdict).toBe("unverified");
  photo = reading({ brand: "General Mills", name: "Cheerios", size: "NET WT 1 LB 2 OZ (18 OZ) (510g)", symbols: [clear] });
  const shot = (await upload("/photo", { country: "US" })).json();
  expect(shot.product.id).toBe(first.product.id);
  expect((await live("Cheerios", "18 oz")).result.verdict).toBe("kosher");
  expect((await live("Cheerios", null)).result.verdict).toBe("kosher");
  expect((await live("Cheerios Honey Nut", "18 oz")).result.verdict).toBe("unverified");
  expect((await live("Cheerios", "12 oz")).result.verdict).toBe("unverified");
});

it("does not stretch a verdict to a size it was not given for", async () => {
  photo = reading({ brand: "Acme", name: "Crackers", size: null, symbols: [clear] });
  const plain = (await upload("/photo", { country: "US" })).json();
  photo = reading({ brand: "Acme", name: "Crackers", size: "200 g" });
  const sized = (await upload("/photo", { country: "US" })).json();
  expect(plain.result.verdict).toBe("kosher"); expect(sized.product.id).not.toBe(plain.product.id); expect(sized.result.verdict).toBe("unverified");
});

it("sends security headers, and allows WebAssembly only outside the dashboard", async () => {
  const csp = async (url: string) => String((await app.inject({ url })).headers["content-security-policy"]);
  expect(await csp("/")).toContain("wasm-unsafe-eval");
  expect(await csp("/admin/")).not.toContain("wasm-unsafe-eval");
  expect((await app.inject({ url: "/no-such-page" })).statusCode).toBe(404);
});
