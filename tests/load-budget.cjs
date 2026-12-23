const { readFileSync, appendFileSync, writeFileSync } = require("node:fs");
const assert = require("node:assert/strict");
const baseline = require("./initial-load-baseline.json");
const allowance = { script: 5, stylesheet: 10, font: 0, image: 0, total: 5 };
const labels = {
  script: "JS",
  stylesheet: "CSS",
  font: "Fonts",
  image: "Images",
  total: "Total",
};

function compare(rows) {
  assert.equal(
    rows.length,
    Object.keys(baseline).length,
    "Expected both production builds",
  );
  const report = [];
  for (const [client, base] of Object.entries(baseline)) {
    const row = rows.find((item) => item.client === client);
    assert(row, "Missing client " + client);
    for (const data of [base, row]) {
      assert.equal(
        data.total,
        data.script + data.stylesheet + data.font + data.image,
        client + " inconsistent total",
      );
    }
    for (const [key, percent] of Object.entries(allowance)) {
      const actual = row[key];
      assert(
        Number.isSafeInteger(actual) && actual > 0,
        client + " invalid " + key,
      );
      const limit = Math.floor((base[key] * (100 + percent)) / 100);
      report.push({
        client,
        type: labels[key],
        baseline: base[key],
        actual,
        delta: actual - base[key],
        limit,
        over: Math.max(0, actual - limit),
      });
    }
  }
  return report;
}
module.exports = compare;
if (require.main === module) {
  const rows = readFileSync(process.argv[2], "utf8")
    .trim()
    .split(/\r?\n/)
    .map((line) => JSON.parse(line));
  const report = compare(rows);
  const lines = [
    "## Initial load at 390 × 844 (bytes)",
    "",
    "| Client | Asset | Baseline | Actual | Change | Limit | Over limit |",
    "|---|---|---:|---:|---:|---:|---:|",
  ];
  for (const item of report) {
    const { client, type, baseline, actual, delta, limit, over } = item;
    lines.push(
      `| ${client} | ${type} | ${baseline} | ${actual} | ${delta > 0 ? "+" : ""}${delta} | ${limit} | ${over} |`,
    );
    if (over) {
      console.error(
        `::error::${client} ${type} +${delta} bytes from baseline, ${over} bytes over limit`,
      );
      process.exitCode = 1;
    }
  }
  const summary = lines.join("\n") + "\n";
  console.log(summary);
  writeFileSync(
    "initial-load-report.json",
    JSON.stringify(report, null, 2) + "\n",
  );
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary);
}
