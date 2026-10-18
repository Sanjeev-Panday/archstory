/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

// No runtime import from vitest here: this file ships in the package, where vitest is not installed.
const PACK_TEST = "tests/pack.test.ts";

// mode "single" is used by `archstory build` (tools/build.ts) to inline everything into one HTML file.
// mode "pack" (npm run test:pack) runs only the tarball smoke test, which the default test run skips.
export default defineConfig(({ mode }) => ({
  base: "./",
  build: { chunkSizeWarningLimit: 900 },
  plugins: [react(), ...(mode === "single" ? [viteSingleFile()] : [])],
  test: mode === "pack"
    ? { include: [PACK_TEST], testTimeout: 600_000 }
    : { include: ["tests/**/*.test.ts"], exclude: ["**/node_modules/**", PACK_TEST] }
}));
