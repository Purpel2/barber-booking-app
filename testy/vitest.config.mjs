import { configDefaults, defineConfig } from "vitest/config";
import path from "path";

const ROOT = path.resolve(import.meta.dirname, "..");

export default defineConfig({
  root: ROOT,
  test: {
    environment: "node",
    globals: true,
    include: ["testy/unit/**/*.test.{ts,tsx}"],
    exclude: [...configDefaults.exclude, "testy/e2e/**"],
  },
  resolve: {
    alias: {
      "@": ROOT,
      "server-only": path.resolve(ROOT, "node_modules/server-only/empty.js"),
    },
  },
});
