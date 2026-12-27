const { readFileSync } = require("node:fs");
const test = require("node:test");
const assert = require("node:assert/strict");
for (const component of [
  "UiTable",
  "UiModal",
  "UiButton",
  "UiInput",
  "FormField",
]) {
  test(component + " stays identical in both standalone builds", () => {
    const read = (client) =>
      readFileSync(`${client}/src/shared/ui/${component}.vue`, "utf8");
    assert.equal(read("app"), read("admin"));
  });
}

for (const file of ["index.ts", "LanguagePicker.vue"]) {
  test("Both clients share language selection and formatting in " + file, () => {
    const read = (client) => readFileSync(client + "/src/shared/i18n/" + file, "utf8");
    assert.equal(read("app"), read("admin"));
  });
}

for (const client of ["app", "admin"]) {
  test(client + " has matching translations for literal UI messages", () => {
    const { readdirSync } = require("node:fs");
    const root = client + "/src/";
    const messages = (locale) =>
      JSON.parse(readFileSync(root + "shared/i18n/" + locale + ".json", "utf8"));
    const uz = messages("uz");
    const ru = messages("ru");
    assert.deepEqual(Object.keys(uz).sort(), Object.keys(ru).sort());
    for (const key of Object.keys(uz)) {
      assert.ok(uz[key].trim() && ru[key].trim(), "Empty translation for " + key);
    }
    const missing = new Set();
    for (const file of readdirSync(root, { recursive: true })) {
      if (!/\.(vue|ts|js)$/.test(file)) continue;
      const source = readFileSync(root + file, "utf8");
      for (const [, , text] of source.matchAll(/\btr\(\s*(["'])(.*?)\1\s*,?\s*\)/g)) {
        if (!Object.hasOwn(uz, text)) missing.add(file + " — " + text);
      }
    }
    assert.deepEqual([...missing], []);
  });
}
