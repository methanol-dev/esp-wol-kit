import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || "https://wol.methanol.io.vn",
  trailingSlash: "always",
  integrations: [
    sitemap({
      lastmod: new Date(),
    }),
  ],
  compressHTML: true,
});
