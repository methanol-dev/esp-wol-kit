import fs from "node:fs";
import path from "node:path";

const HOST = "wol.methanol.io.vn";
const INDEXNOW_KEY = "8ef9be1860545469eb8c43411d1dc92c";
const KEY_LOCATION = `https://${HOST}/${INDEXNOW_KEY}.txt`;
const ENDPOINT = "https://api.indexnow.org/indexnow";
const DIST_DIR = path.resolve("dist");
const CHUNK_SIZE = 10000;

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const nonBlocking = args.has("--non-blocking");

function warnOrFail(message) {
  if (nonBlocking) {
    console.warn(`[indexnow] WARNING: ${message}`);
    process.exit(0);
  }
  console.error(`[indexnow] ERROR: ${message}`);
  process.exit(1);
}

function collectSitemapUrls() {
  if (!fs.existsSync(DIST_DIR)) {
    warnOrFail(`dist directory not found at ${DIST_DIR}. Run npm run build first.`);
  }
  const keyFile = path.join(DIST_DIR, `${INDEXNOW_KEY}.txt`);
  if (!fs.existsSync(keyFile)) {
    warnOrFail(`IndexNow key file missing in dist/: ${keyFile}`);
  }
  const keyContent = fs.readFileSync(keyFile, "utf8").trim();
  if (keyContent !== INDEXNOW_KEY) {
    warnOrFail(`IndexNow key file mismatch in dist/: got "${keyContent}"`);
  }

  const files = fs
    .readdirSync(DIST_DIR)
    .filter((f) => f.startsWith("sitemap-") && f.endsWith(".xml") && f !== "sitemap-index.xml")
    .sort();

  if (files.length === 0) {
    warnOrFail("No sitemap-*.xml files found in dist/.");
  }

  const urls = new Set();
  const locRe = new RegExp(`<loc>(https://${HOST.replace(/\./g, "\\.")}/[^<]*)</loc>`, "g");
  for (const file of files) {
    const xml = fs.readFileSync(path.join(DIST_DIR, file), "utf8");
    for (const match of xml.matchAll(locRe)) {
      urls.add(match[1].trim());
    }
  }
  return Array.from(urls);
}

async function submitBatch(urlList, batchIdx, totalBatches) {
  const payload = {
    host: HOST,
    key: INDEXNOW_KEY,
    keyLocation: KEY_LOCATION,
    urlList,
  };

  if (dryRun) {
    console.log(
      `[indexnow] DRY RUN batch ${batchIdx}/${totalBatches}: ${urlList.length} URLs ready for ${ENDPOINT}`
    );
    console.log("[indexnow] Sample payload:", JSON.stringify({ ...payload, urlList: urlList.slice(0, 5) }, null, 2));
    return;
  }

  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  if (res.status === 200 || res.status === 202) {
    console.log(`[indexnow] Batch ${batchIdx}/${totalBatches} accepted (HTTP ${res.status}): ${urlList.length} URLs`);
    return;
  }

  const body = await res.text().catch(() => "");
  warnOrFail(`Batch ${batchIdx}/${totalBatches} returned HTTP ${res.status}: ${body.slice(0, 300)}`);
}

async function main() {
  const urls = collectSitemapUrls();
  if (urls.length === 0) {
    warnOrFail("Extracted 0 URLs from dist sitemaps.");
  }

  const totalBatches = Math.ceil(urls.length / CHUNK_SIZE);
  console.log(`[indexnow] Found ${urls.length} indexable URLs (${totalBatches} batch(es)) for ${HOST}`);

  try {
    for (let i = 0; i < totalBatches; i++) {
      const batch = urls.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
      await submitBatch(batch, i + 1, totalBatches);
    }
  } catch (err) {
    warnOrFail(`Request failed: ${err instanceof Error ? err.message : String(err)}`);
  }
}

main();
