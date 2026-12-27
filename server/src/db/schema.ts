import { sql } from "drizzle-orm";
import { bigserial, boolean, date, index, integer, jsonb, numeric, pgTable, serial, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import type { Findings } from "../rules/types.js";

const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const words = (name: string) => text(name).array().notNull().default(sql`'{}'::text[]`);

export const certifiers = pgTable("certifiers", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  symbolDescription: text("symbol_description").notNull(),
  country: text("country").notNull(),
  enabled: boolean("enabled").notNull().default(true),
});

export const products = pgTable("products", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name"),
  nameAlt: text("name_alt"),
  brand: text("brand"),
  size: text("size"),
  ingredients: text("ingredients"),
  origin: text("origin").notNull(),
  /** Normalised brand + name words, without the size. Identifies a product seen without a barcode. */
  identityKey: text("identity_key"),
  /** Normalised size such as "190g"; null when unknown. */
  sizeKey: text("size_key"),
  tokens: words("tokens"),
  findings: jsonb("findings").$type<Findings>(),
  imageId: uuid("image_id"),
  needsReview: boolean("needs_review").notNull().default(false),
  flagged: boolean("flagged").notNull().default(false),
  scanCount: integer("scan_count").notNull().default(0),
  createdAt: created(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
}, (t) => [index().on(t.identityKey), index().on(t.needsReview, t.scanCount), index().using("gin", t.tokens)]);

export const barcodes = pgTable("barcodes", {
  /** GTIN-14, zero padded. */
  code: text("code").primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  createdAt: created(),
}, (t) => [index().on(t.productId)]);

export const sources = pgTable("sources", {
  id: serial("id").primaryKey(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  country: text("country").notNull(),
  url: text("url"),
  /** Importer key; "csv" means uploaded by hand. */
  importer: text("importer").notNull(),
});

export const imports = pgTable("imports", {
  id: serial("id").primaryKey(),
  sourceId: integer("source_id").notNull().references(() => sources.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["pending", "published", "superseded", "rejected"] }).notNull(),
  sourceDate: date("source_date"),
  rowCount: integer("row_count").notNull(),
  skipped: integer("skipped").notNull().default(0),
  createdAt: created(),
}, (t) => [index().on(t.sourceId, t.status)]);

export const listings = pgTable("listings", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  importId: integer("import_id").notNull().references(() => imports.id, { onDelete: "cascade" }),
  barcode: text("barcode"),
  name: text("name").notNull(),
  nameAlt: text("name_alt"),
  brand: text("brand"),
  size: text("size"),
  status: text("status", { enum: ["kosher", "not_kosher"] }).notNull(),
  certifier: text("certifier"),
  category: text("category"),
  conditions: text("conditions"),
  /** Valid only for particular lots or dates, which a scan cannot confirm. */
  lotRestricted: boolean("lot_restricted").notNull().default(false),
  expiresAt: date("expires_at"),
  tokens: words("tokens"),
}, (t) => [index().on(t.importId), index().on(t.barcode), index().using("gin", t.tokens)]);

export const admins = pgTable("admins", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: created(),
});

export const adminSessions = pgTable("admin_sessions", {
  tokenHash: text("token_hash").primaryKey(),
  adminId: integer("admin_id").notNull().references(() => admins.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const decisions = pgTable("decisions", {
  id: serial("id").primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  verdict: text("verdict", { enum: ["kosher", "not_kosher", "unverified"] }).notNull(),
  category: text("category"),
  certifierId: integer("certifier_id").references(() => certifiers.id),
  note: text("note"),
  adminId: integer("admin_id").references(() => admins.id),
  createdAt: created(),
}, (t) => [index().on(t.productId, t.id)]);

/** A clear agency symbol that Opus read on this product's packaging. */
export const symbolSightings = pgTable("symbol_sightings", {
  id: serial("id").primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  certifierId: integer("certifier_id").notNull().references(() => certifiers.id),
  category: text("category"),
  createdAt: created(),
}, (t) => [uniqueIndex().on(t.productId, t.certifierId)]);

export const images = pgTable("images", {
  id: uuid("id").primaryKey(),
  productId: uuid("product_id").references(() => products.id, { onDelete: "cascade" }),
  createdAt: created(),
}, (t) => [index().on(t.productId)]);

export const devices = pgTable("devices", {
  id: uuid("id").primaryKey().defaultRandom(),
  tokenHash: text("token_hash").notNull().unique(),
  createdAt: created(),
});

export const scans = pgTable("scans", {
  id: uuid("id").primaryKey(),
  deviceId: uuid("device_id").notNull().references(() => devices.id, { onDelete: "cascade" }),
  mode: text("mode", { enum: ["barcode", "photo", "live"] }).notNull(),
  country: text("country").notNull(),
  createdAt: created(),
}, (t) => [index().on(t.createdAt)]);

export const scanItems = pgTable("scan_items", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  scanId: uuid("scan_id").notNull().references(() => scans.id, { onDelete: "cascade" }),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  verdict: text("verdict").notNull(),
  basis: text("basis").notNull(),
}, (t) => [uniqueIndex().on(t.scanId, t.productId), index().on(t.productId)]);

export const reports = pgTable("reports", {
  id: serial("id").primaryKey(),
  productId: uuid("product_id").notNull().references(() => products.id, { onDelete: "cascade" }),
  deviceId: uuid("device_id").references(() => devices.id, { onDelete: "set null" }),
  message: text("message").notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  createdAt: created(),
});

export const aiUsage = pgTable("ai_usage", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  model: text("model").notNull(),
  purpose: text("purpose").notNull(),
  inputTokens: integer("input_tokens").notNull(),
  outputTokens: integer("output_tokens").notNull(),
  costUsd: numeric("cost_usd", { precision: 12, scale: 6, mode: "number" }).notNull(),
  millis: integer("millis").notNull(),
  createdAt: created(),
}, (t) => [index().on(t.createdAt)]);
