/// <reference types="vitest/config" />
import { getViteConfig } from "astro/config";

// Astro's Vite plugin is required to import `.astro` components in Vitest. The project's
// astro.config.mjs is deliberately not loaded (`configFile: false`): its Cloudflare adapter boots a
// workerd Vite environment that Vitest cannot run in. Only srcDir is declared inline; the rendered
// pages are plain Astro with no client islands.
export default getViteConfig(
  {
    test: {
      include: ["lib/**/*.test.ts"],
    },
  },
  {
    configFile: false,
    srcDir: "./app",
  },
);
