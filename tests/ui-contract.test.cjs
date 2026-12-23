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
