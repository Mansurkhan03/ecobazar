// Usage: node tests/media-budget.cjs /path/to/baseline/dist
const { chromium } = require("../app/node_modules/playwright");
const { readFileSync, mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join, extname } = require("node:path");
const { execFileSync } = require("node:child_process");
const { createServer } = require("node:http");
const assert = require("node:assert/strict");
const dir = mkdtempSync(join(tmpdir(), "ecobazar-images-"));
execFileSync("php", [
  "-r",
  String.raw`require "api/vendor/autoload.php";
App\Component\Media\ResponsiveImages::write(imagecreatefromstring(file_get_contents("app/public/shopery/1d413.png")),$argv[1]);`,
  join(dir, "original.webp"),
]);
const sizes = [192, 384, 768, 1280];
const mime = {
  ".js": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".avif": "image/avif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};
function catalog(modern) {
  return Array.from({ length: 8 }, (_, i) => {
    const src = "/media/" + i + ".webp";
    const set = (fmt) =>
      sizes.map((w) => src + "." + w + "." + fmt + " " + w + "w").join(", ");
    return {
      id: i + 1,
      name: "Apple " + i,
      images: [src],
      category: "Fruit",
      unit: "kg",
      price: 12500,
      stock: 4,
      currency: "UZS",
      ...(modern
        ? { imageSources: [{ avif: set("avif"), webp: set("webp") }] }
        : {}),
    };
  });
}
async function measure(browser, width, modern, detail = false) {
  const items = catalog(modern);
  const api = {
    "/api/products": { items, total: items.length },
    "/api/products/1": items[0],
    "/api/categories": ["Fruit"],
    "/api/settings": { currency: "UZS", storeName: "Eco" },
    "/api/cart": { items: [] },
  };
  let bytes = 0;
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    try {
      if (api[path]) {
        res.setHeader("Content-Type", "application/json");
        return res.end(JSON.stringify(api[path]));
      }
      const media = /^\/media\/\d+(\.webp(?:\.\d+\.(?:avif|webp))?)$/.exec(
        path,
      );
      const file = media
        ? join(dir, "original" + media[1])
        : join(
            modern ? "app/dist" : process.argv[2],
            path === "/" || path === "/product/1" ? "index.html" : path,
          );
      const data = readFileSync(file);
      if (media) bytes += data.length;
      res.setHeader(
        "Content-Type",
        mime[extname(file)] || "application/octet-stream",
      );
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  const page = await browser.newPage({
    viewport: { width, height: 844 },
    deviceScaleFactor: 1,
  });
  try {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 20,
      downloadThroughput: 2500000,
      uploadThroughput: 1000000,
    });
    await page.addInitScript(() => {
      window.lcp = window.cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.lcp = e.startTime;
      }).observe({ type: "largest-contentful-paint", buffered: true });
      new PerformanceObserver((list) => {
        for (const e of list.getEntries())
          if (!e.hadRecentInput) window.cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(
      "http://127.0.0.1:" +
        server.address().port +
        (detail ? "/product/1" : "/"),
    );
    const lead = page.locator(detail ? ".product img" : ".card img").first();
    await lead.waitFor({ timeout: 7000 });
    await lead.evaluate((img) => img.decode());
    await page.waitForLoadState("networkidle");
    const src = await lead.evaluate((img) => img.currentSrc);
    const metrics = await page.evaluate(() => ({
      lcp: window.lcp,
      cls: window.cls,
    }));
    assert(metrics.lcp > 0);
    if (modern) {
      const expected = detail
        ? width === 390
          ? 384
          : 768
        : width === 390
          ? 192
          : 384;
      assert(src.endsWith("." + expected + ".avif"), src);
      assert(metrics.cls < 0.1, JSON.stringify(metrics));
    }
    return { ...metrics, bytes, src: src.split("/").pop() };
  } finally {
    await page.close();
    server.close();
  }
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
  });
  try {
    for (const width of [390, 1440]) {
      const runs = [[], []];
      for (let i = 0; i < 3; i++)
        for (const v of [0, 1]) runs[v].push(await measure(browser, width, v));
      const [before, after] = runs.map(
        (group) => group.sort((a, b) => a.lcp - b.lcp)[1],
      );
      console.log(
        JSON.stringify({
          width,
          before,
          after,
          detail: await measure(browser, width, true, true),
        }),
      );
      assert(after.bytes < before.bytes);
    }
  } finally {
    await browser.close();
  }
})();
