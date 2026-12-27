import cookie from "@fastify/cookie";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { sql } from "drizzle-orm";
import Fastify from "fastify";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { hashPassword } from "./auth.js";
import type { Config } from "./config.js";
import type { Db } from "./db/index.js";
import { admins } from "./db/schema.js";
import { BadImage } from "./images.js";
import { adminRoutes } from "./routes/admin.js";
import { appRoutes, type Deps } from "./routes/app.js";

export async function buildServer(deps: Deps, opts: { production: boolean; logger?: boolean }) {
  const app = Fastify({ logger: opts.logger ?? true, bodyLimit: 20_000_000 });
  app.setErrorHandler((err: Error & { statusCode?: number }, req, reply) => {
    if (err instanceof z.ZodError) return reply.code(400).send({ error: "bad_request", detail: z.prettifyError(err) });
    if (err instanceof BadImage) return reply.code(422).send({ error: "bad_image" });
    if (err.statusCode && err.statusCode < 500) return reply.code(err.statusCode).send({ error: err.statusCode === 429 ? "too_many_requests" : "bad_request", detail: err.message });
    req.log.error(err);
    return reply.code(500).send({ error: "server_error" });
  });
  await app.register(cookie);
  await app.register(multipart);
  await app.register(rateLimit, {
    global: false,
    // Railway's edge sets X-Real-IP to the visitor's address. The socket address is only an edge server.
    keyGenerator: (req) => (opts.production && req.headers["x-real-ip"]?.toString()) || req.ip,
  });

  app.get("/health", async () => { await deps.db.execute(sql`select 1`); return { ok: true }; });
  await app.register((a) => appRoutes(a, deps), { prefix: "/v1" });
  await app.register((a) => adminRoutes(a, { db: deps.db, store: deps.store, secureCookies: opts.production }), { prefix: "/admin/api" });

  const built = (name: string) => { const dir = fileURLToPath(new URL(`../../${name}/dist`, import.meta.url)); return existsSync(dir) ? dir : null; };
  const dashboard = built("admin"), scanner = built("web");
  if (dashboard) {
    await app.register(fastifyStatic, { root: dashboard, prefix: "/admin/" });
    app.get("/admin", (_req, reply) => reply.redirect("/admin/"));
  }
  // The browser scanner. Its files are registered one by one, so unknown paths stay plain 404s.
  if (scanner) await app.register(fastifyStatic, { root: scanner, prefix: "/", wildcard: false, decorateReply: !dashboard });
  else if (dashboard) app.get("/", (_req, reply) => reply.redirect("/admin/"));

  app.addHook("onSend", async (req, reply) => {
    reply.header("x-content-type-options", "nosniff");
    if (req.url.startsWith("/v1")) return;
    // The scanner's barcode reader is WebAssembly, and it previews photos from memory. The dashboard needs neither.
    const extra = req.url.startsWith("/admin") ? "" : " script-src 'self' 'wasm-unsafe-eval'; img-src 'self' blob:;";
    reply.header("content-security-policy", `default-src 'self';${extra} style-src 'self' 'unsafe-inline'; frame-ancestors 'none'`);
    reply.header("referrer-policy", "same-origin");
  });
  return app;
}

/** Creates the first admin from the environment. Later password changes in the environment do nothing. */
export async function ensureAdmin(db: Db, c: Pick<Config, "ADMIN_EMAIL" | "ADMIN_PASSWORD">): Promise<boolean> {
  const existing = await db.select({ id: admins.id }).from(admins).limit(1);
  if (existing.length) return true;
  if (!c.ADMIN_EMAIL || !c.ADMIN_PASSWORD) return false;
  await db.insert(admins).values({ email: c.ADMIN_EMAIL.toLowerCase(), passwordHash: await hashPassword(c.ADMIN_PASSWORD) }).onConflictDoNothing();
  return true;
}
