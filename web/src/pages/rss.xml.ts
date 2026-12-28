import type { APIRoute } from "astro";
import { GUIDES, SITE, TOOLS } from "../config/site";
import { EN_GUIDES, EN_TOOLS } from "../config/site-en";

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

interface FeedItem {
  title: string;
  link: string;
  description: string;
  pubDate: string;
  category: string;
}

export const GET: APIRoute = () => {
  const base = SITE.url;
  const items: FeedItem[] = [
    ...TOOLS.map((t) => ({
      title: t.title,
      link: `${base}${t.slug}`,
      description: t.description,
      pubDate: new Date("2026-12-28T00:00:00Z").toUTCString(),
      category: `VI Tool · ${t.category}`,
    })),
    ...EN_TOOLS.map((t) => ({
      title: t.title,
      link: `${base}${t.slug}`,
      description: t.description,
      pubDate: new Date("2026-12-28T00:00:00Z").toUTCString(),
      category: `EN Tool · ${t.category}`,
    })),
    ...GUIDES.map((g) => ({
      title: g.title,
      link: `${base}${g.slug}`,
      description: g.description,
      pubDate: new Date(`${g.updatedAt}T00:00:00Z`).toUTCString(),
      category: `VI · ${g.category}`,
    })),
    ...EN_GUIDES.map((g) => ({
      title: g.title,
      link: `${base}${g.slug}`,
      description: g.description,
      pubDate: new Date(`${g.updatedAt}T00:00:00Z`).toUTCString(),
      category: `EN · ${g.category}`,
    })),
  ].sort((a, b) => new Date(b.pubDate).getTime() - new Date(a.pubDate).getTime());

  const xmlItems = items
    .map(
      (item) => `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="true">${escapeXml(item.link)}</guid>
      <description>${escapeXml(item.description)}</description>
      <category>${escapeXml(item.category)}</category>
      <pubDate>${item.pubDate}</pubDate>
    </item>`
    )
    .join("\n");

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>ESP-WOL-Kit — Guides &amp; Wake-on-LAN Tools</title>
    <link>${escapeXml(base)}/</link>
    <description>Bilingual Vietnamese &amp; English guides, CGNAT fixes, and free browser Wake-on-LAN tools for ESP-WOL-Kit (v${escapeXml(SITE.version)}).</description>
    <language>en</language>
    <atom:link href="${escapeXml(base)}/rss.xml" rel="self" type="application/rss+xml" />
    <lastBuildDate>${new Date("2026-12-28T06:00:00Z").toUTCString()}</lastBuildDate>
${xmlItems}
  </channel>
</rss>
`;

  return new Response(rss, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
};
