import { defineConfig } from "vitest/config";
// API test files share one database, so files run one after another.
export default defineConfig({ test: { fileParallelism: false, testTimeout: 15000 } });
