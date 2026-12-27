import { z } from "zod";

const Env = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().default(8080),
  HOST: z.string().default("0.0.0.0"),
  DATA_DIR: z.string().default("./data"),
  ANTHROPIC_API_KEY: z.string().optional(),
  AI_DAILY_BUDGET_USD: z.coerce.number().nonnegative().default(10),
  ADMIN_EMAIL: z.email().optional(),
  ADMIN_PASSWORD: z.string().min(12, "ADMIN_PASSWORD needs at least 12 characters").optional(),
  NODE_ENV: z.string().default("development"),
});
export type Config = z.infer<typeof Env>;
export const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config =>
  // An empty variable means unset.
  Env.parse(Object.fromEntries(Object.entries(env).filter(([, v]) => v !== "")));
