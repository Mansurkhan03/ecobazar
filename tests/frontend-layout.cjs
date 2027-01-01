// Usage: node tests/frontend-layout.cjs app/dist admin/dist /tmp/layout
const { chromium } = require("../app/node_modules/playwright");
const { join } = require("node:path");
const { mkdirSync } = require("node:fs");
const [shop, admin, output] = process.argv.slice(2);
const product = {
  id: 1,
  name: "Apple",
  price: 13000,
  stock: 12,
  images: ["/shopery/9424a.png"],
  category: "Fruit",
  unit: "kg",
  currency: "UZS",
};
const fixtures = {
  "/api/settings": { storeName: "Ecobazar", currency: "UZS" },
  "/api/products": { items: [product], total: 1 },
  "/api/categories": ["Fruit"],
  "/api/cart": { items: [{ product, quantity: 1 }] },
  "/api/delivery-zones": [],
  "/api/wishlist": [],
  "/api/me": { id: 1, email: "owner@example.test", roles: ["ROLE_ADMIN"] },
  "/api/admin/promo-codes": {
    items: [
      {
        id: 1,
        code: "SUMMER",
        discountType: "percentage",
        discountValue: 10,
        usedCount: 2,
        isActive: true,
      },
    ],
    total: 1,
  },
};
(async () => {
  mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_BIN,
  });
  try {
    for (const width of [390, 768, 1440]) {
      for (const [dir, name, path, selector] of [
        [shop, "catalog", "/shop", ".card h3"],
        [shop, "checkout", "/checkout", ".billing-grid"],
        [admin, "table", "/#/promo-codes", "tbody td"],
        [admin, "form", "/#/promo-codes/new", "fieldset input"],
      ]) {
        const page = await browser.newPage({
          viewport: { width, height: 844 },
        });
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.message));
        await page.addInitScript(() => {
          sessionStorage.setItem("access", "buyer");
          sessionStorage.setItem("admin.access", "owner");
        });
        await page.route("**/*", async (r) => {
          const url = new URL(r.request().url());
          if (url.origin !== "https://shop.test") return r.abort();
          if (Object.hasOwn(fixtures, url.pathname))
            return r.fulfill({ json: fixtures[url.pathname] });
          try {
            await r.fulfill({
              path: join(
                dir,
                r.request().resourceType() === "document"
                  ? "index.html"
                  : url.pathname,
              ),
            });
          } catch {
            errors.push(url.pathname);
            await r.abort();
          }
        });
        await page.goto("https://shop.test" + path, {
          waitUntil: "networkidle",
        });
        await page.locator(selector).first().waitFor({ timeout: 5000 });
        const overflow = await page.evaluate(async () => {
          await document.fonts.ready;
          const fields = [...document.querySelectorAll("fieldset label")];
          return Math.max(
            document.documentElement.scrollWidth - innerWidth,
            ...fields.map((label) => label.scrollWidth - label.clientWidth),
          );
        });
        console.log(name, width, overflow, errors);
        if (overflow > 0 || errors.length) process.exitCode = 1;
        await page.screenshot({
          path: join(output, name + "-" + width + ".png"),
          fullPage: true,
          animations: "disabled",
        });
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
})();
