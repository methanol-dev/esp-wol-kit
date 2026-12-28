import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";

const SITE_URL = (process.env.PUBLIC_SITE_URL || "https://wol.methanol.io.vn").replace(/\/$/, "");

const ROUTE_PAIRS = [
  { vi: "/", en: "/en/" },
  { vi: "/download/", en: "/en/download/" },
  { vi: "/huong-dan/", en: "/en/guides/" },
  { vi: "/chinh-sach-bao-mat/", en: "/en/privacy/" },
  { vi: "/cong-cu/", en: "/en/tools/" },
  { vi: "/cong-cu/tao-goi-wol/", en: "/en/tools/wol-packet-generator/" },
  { vi: "/cong-cu/chan-doan-loi-wol/", en: "/en/tools/wol-troubleshooter/" },
  {
    vi: "/huong-dan/wake-on-lan-cgnat-viettel-fpt-vnpt/",
    en: "/en/guides/wake-pc-behind-cgnat-starlink/",
  },
  {
    vi: "/huong-dan/combo-bat-pc-tu-xa-parsec-moonlight-rustdesk/",
    en: "/en/guides/remote-gaming-parsec-moonlight-esp8266/",
  },
  {
    vi: "/huong-dan/sua-loi-wake-on-lan-windows-10-11/",
    en: "/en/guides/fix-windows-11-wake-on-lan-fast-startup/",
  },
  {
    vi: "/huong-dan/bat-wake-on-lan-bios/",
    en: "/en/guides/wake-on-lan-bios-asus-msi-gigabyte-asrock/",
  },
  {
    vi: "/huong-dan/bat-tat-may-tinh-tu-xa-qua-telegram/",
    en: "/en/guides/turn-on-and-off-pc-remotely-telegram/",
  },
  {
    vi: "/huong-dan/bat-wake-on-lan-laptop-ubuntu-linux/",
    en: "/en/guides/wake-on-lan-ubuntu-linux-ethtool-systemd/",
  },
];

const normalizePath = (pathname) =>
  pathname === "/" ? "/" : pathname.endsWith("/") ? pathname : `${pathname}/`;

const ALT_LINKS_BY_PATH = new Map();
for (const pair of ROUTE_PAIRS) {
  const viUrl = new URL(pair.vi, SITE_URL).toString();
  const enUrl = new URL(pair.en, SITE_URL).toString();
  const links = [
    { lang: "vi", url: viUrl },
    { lang: "en", url: enUrl },
    { lang: "x-default", url: enUrl },
  ];
  ALT_LINKS_BY_PATH.set(normalizePath(pair.vi), links);
  ALT_LINKS_BY_PATH.set(normalizePath(pair.en), links);
}

export default defineConfig({
  site: SITE_URL,
  trailingSlash: "always",
  integrations: [
    sitemap({
      lastmod: new Date(),
      filter: (page) => {
        const pathname = new URL(page).pathname;
        return pathname !== "/404/" && pathname !== "/404.html" && pathname !== "/404";
      },
      serialize: (item) => {
        const pathname = normalizePath(new URL(item.url).pathname);
        const links = ALT_LINKS_BY_PATH.get(pathname);
        if (links) {
          return {
            ...item,
            links: links.map((link) => ({ ...link })),
          };
        }
        return item;
      },
    }),
  ],
  compressHTML: true,
});
