// Production assets, empty cache and a fixed storefront fixture. No external traffic.
const { chromium } = require("../app/node_modules/playwright");
const { readFileSync } = require("node:fs");
const { join } = require("node:path");
const { gzipSync } = require("node:zlib");

async function measure(browser, client, dir) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const bytes = { script: 0, stylesheet: 0, font: 0, image: 0 };
  const files = new Set();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const items = Array.from({ length: 12 }, (_, i) => ({
    id: i + 1,
    name: "Apple " + i,
    category: "Fruit",
    unit: "kg",
    stock: 2,
    price: 15000,
    currency: "UZS",
    images: ["/shopery/9424a.png?item=" + i],
  }));
  const api = {
    "/api/settings": { storeName: "Ecobazar", currency: "UZS" },
    "/api/categories": [{ id: 1, name: "Fruit", visible: true, isFeatured: true }],
    "/api/homepage": {
      curatedCategories: false,
      items: [
        { id: 1, kind: "slide", title: "Fresh market", target: "/shop", image: "/home/farmer.webp" },
        { id: 2, kind: "banner", title: "Lowest price", target: "/shop", image: "/home/delivery.webp" },
        { id: 3, kind: "banner", title: "Top rated", target: "/shop", image: "/home/herbs.webp" },
        { id: 4, kind: "seasonal", title: "Fresh market", target: "/shop", image: "/home/fresh.webp" },
      ],
      sections: { popular: items.slice(0, 10), new: items, affordable: items },
    },
    "/api/products": { items, total: items.length },
    "/api/cart": { items: [] },
  };
  await page.route("**/*", async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (url.origin !== "https://shop.test") return route.abort();
    if (url.pathname === "/api/telemetry" && req.method() === "POST")
      return route.fulfill({ status: 204 });
    if (req.method() === "GET" && Object.hasOwn(api, url.pathname))
      return route.fulfill({ json: api[url.pathname] });
    const path = join(dir, url.pathname === "/" ? "index.html" : url.pathname);
    try {
      const type = req.resourceType();
      if (Object.hasOwn(bytes, type) && !files.has(url.href)) {
        files.add(url.href);
        const data = readFileSync(path);
        bytes[type] += ["script", "stylesheet"].includes(type)
          ? gzipSync(data).length
          : data.length;
      }
      await route.fulfill({ path });
    } catch {
      errors.push(url.pathname);
      await route.abort();
    }
  });
  await page.goto("https://shop.test/", { waitUntil: "networkidle" });
  await page
    .locator(client === "app" ? ".card h3" : "input[type=password]")
    .first()
    .waitFor({ timeout: 5000 });
  if (errors.length) throw Error(errors.join(", "));
  console.log(
    JSON.stringify({
      client,
      ...bytes,
      total: Object.values(bytes).reduce((a, b) => a + b, 0),
    }),
  );
  await page.close();
}
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
  });
  try {
    await measure(browser, "app", process.argv[2] || "app/dist");
    await measure(browser, "admin", process.argv[3] || "admin/dist");
  } finally {
    await browser.close();
  }
})();
