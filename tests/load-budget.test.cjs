const test = require("node:test");
const assert = require("node:assert/strict");
const compare = require("./load-budget.cjs");
const base = require("./initial-load-baseline.json");
const sample = () =>
  Object.entries(base).map(([client, data]) => ({ client, ...data }));
test("baseline passes and incomplete measurements fail", () => {
  assert(compare(sample()).every((entry) => entry.over === 0));
  assert.throws(() => compare(sample().slice(1)));
  const rows = sample();
  rows[0].total++;
  assert.throws(() => compare(rows));
});
for (const [field, label] of Object.entries({
  script: "JS",
  stylesheet: "CSS",
  font: "Fonts",
  image: "Images",
})) {
  test("reports inflated " + label + " and total", () => {
    const rows = sample();
    const delta = Math.floor(rows[0].total * 0.05) + 1;
    rows[0][field] += delta;
    rows[0].total += delta;
    const issues = compare(rows).filter((entry) => entry.over > 0);
    assert.deepEqual(
      issues.map((entry) => entry.type),
      [label, "Total"],
    );
    assert(
      issues.every((entry) => entry.delta === delta && entry.client === "app"),
    );
  });
}
