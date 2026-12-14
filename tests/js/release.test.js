"use strict";
// scripts/release.js, without going online: a data: URL stands in for the download.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Rules = require("../../web/static/rules.js");
const SheetFile = require("../../web/static/sheetfile.js");
const { fetchRules, checkPage } = require("../../scripts/release.js");

const root = path.join(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const pinFor = (text, sha256 = crypto.createHash("sha256").update(text).digest("hex")) =>
  ({ name: "rules.jsonl", url: `data:text/plain;base64,${Buffer.from(text).toString("base64")}`, sha256 });

function folder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tome-release-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("the pin names one version of the data, by its hash", () => {
  const pin = JSON.parse(read("release-rules.json"));
  assert.match(pin.sha256, /^[0-9a-f]{64}$/);
  assert.equal(pin.url, `https://github.com/StoneSongInn/srd-data/releases/download/${pin.version}/${pin.name}`);
});

test("the data is kept only if its hash is the pinned one", async (t) => {
  const dir = folder(t);
  await assert.rejects(fetchRules(pinFor("changed", "0".repeat(64)), dir), /isn't the file release-rules\.json names/);
  assert.deepEqual(fs.readdirSync(dir), []);
  const file = await fetchRules(pinFor("the data"), dir);
  assert.equal(fs.readFileSync(file, "utf8"), "the data");
  // Already there: not downloaded again. Damaged: downloaded again.
  await fetchRules({ ...pinFor("the data"), url: "data:broken" }, dir);
  fs.writeFileSync(file, "damaged");
  await fetchRules(pinFor("the data"), dir);
  assert.equal(fs.readFileSync(file, "utf8"), "the data");
});

test("a character of every class is made with the page's rules data", () => {
  const page = (rules) => SheetFile.embed(read("web/tome.html"), "rules-data", rules);
  const srd = Rules.load([{ name: "srd.jsonl", data: read("tests/data/srd-5.2.1.jsonl") }]);
  assert.equal(checkPage(page(srd), [1]), 12);
  assert.throws(() => checkPage(page(null)), /no classes/);
});
