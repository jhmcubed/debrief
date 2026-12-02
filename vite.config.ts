/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// base "./": the built files work from any folder, so the same build serves debrief.outside.wiki and its Pages
// address (debrief-3i2.pages.dev), or could live under a path.
export default defineConfig({
  base: "./",
  plugins: [react()],
  worker: { format: "es" },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}", "tests/**/*.test.{ts,tsx}"],
  },
});
