import { defineConfig, envField } from "astro/config";
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  srcDir: "./app",
  output: "static",
  server: { port: 3000 },
  session: false,
  // Type declarations only. These fields are not read through Astro's env system: runtime values
  // come from runtimeEnv() in lib/portalApi.ts (Cloudflare worker binding), so the schema's
  // `url: true` validation never runs on that path. Optional so `astro build` needs no secrets;
  // the API routes answer 503 when they are absent.
  env: {
    schema: {
      BOOKING_SECRET: envField.string({ context: "server", access: "secret", optional: true }),
      N8N_WEBHOOK_BASE_URL: envField.string({ context: "server", access: "secret", optional: true, url: true }),
      GHL_CALENDAR_BASE_URL: envField.string({ context: "server", access: "secret", optional: true, url: true }),
      GHL_CAL_SLUG_HYGIENE: envField.string({ context: "server", access: "secret", optional: true }),
      GHL_CAL_SLUG_NEW_PATIENT: envField.string({ context: "server", access: "secret", optional: true }),
      GHL_CAL_SLUG_CONSULT: envField.string({ context: "server", access: "secret", optional: true }),
      GHL_CAL_SLUG_EMERGENCY: envField.string({ context: "server", access: "secret", optional: true }),
    },
  },
  integrations: [react()],
  adapter: cloudflare({ imageService: "passthrough" }),
  vite: {
    plugins: [tailwindcss()],
  },
});
