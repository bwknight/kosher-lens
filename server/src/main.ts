import { ClaudeVision } from "./ai/vision.js";
import { loadConfig } from "./config.js";
import { openDb } from "./db/index.js";
import { ImageStore } from "./images.js";
import { lookupOpenFoodFacts } from "./openfoodfacts.js";
import { buildServer, ensureAdmin } from "./server.js";

const config = loadConfig();
const { db, close } = await openDb(config.DATABASE_URL);
const app = await buildServer(
  { db, vision: new ClaudeVision(db, config.ANTHROPIC_API_KEY, config.AI_DAILY_BUDGET_USD), lookup: lookupOpenFoodFacts, store: new ImageStore(config.DATA_DIR) },
  { production: config.NODE_ENV === "production" },
);
if (!(await ensureAdmin(db, config))) app.log.warn("No admin account yet. Set ADMIN_EMAIL and ADMIN_PASSWORD, then restart.");
if (!config.ANTHROPIC_API_KEY) app.log.warn("ANTHROPIC_API_KEY is not set, so photo and live modes are unavailable.");
await app.listen({ port: config.PORT, host: config.HOST });
for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, async () => { await app.close(); await close(); process.exit(0); });
