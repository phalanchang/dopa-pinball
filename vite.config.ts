import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  test: { include: [process.env.SIM ? "tests/sim/**/*.test.ts" : "tests/unit/**/*.test.ts"] },
});
