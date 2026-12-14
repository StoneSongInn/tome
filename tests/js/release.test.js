"use strict";
// scripts/release.js, without going online: a function stands in for fetch.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Rules = require("../../web/static/rules.js");
const SheetFile = require("../../web/static/sheetfile.js");
const { rulesURL, fetchRules, checkPage } = require("../../scripts/release.js");

const root = path.join(__dirname, "../..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const sha256 = (text) => crypto.createHash("sha256").update(text).digest("hex");
const pin = { name: "rules.jsonl", version: "v1.2.3", sha256: sha256("the data") };

test("the pin names one version of the data, by its hash", () => {
  const real = JSON.parse(read("release-rules.json"));
  assert.deepEqual(Object.keys(real), ["name", "version", "sha256"]);
  assert.match(real.sha256, /^[0-9a-f]{64}$/);
  assert.equal(rulesURL(real), `https://github.com/StoneSongInn/srd-data/releases/download/${real.version}/${real.name}`);
});

test("the pin can't name anything but a file of an srd-data release", () => {
  for (const version of ["latest", "v1.0", "v1.0.0/../../../../other/releases/download/v1.0.0", "https://example.com/", undefined]) {
    assert.throws(() => rulesURL({ ...pin, version }), /version .* isn't like/);
  }
  for (const name of ["../x.jsonl", "a/b.jsonl", "rules.html", "x.jsonl?y", ".jsonl", undefined]) {
    assert.throws(() => rulesURL({ ...pin, name }), /isn't a \.jsonl file name/);
  }
});

test("the data is used only if its hash is the pinned one", async () => {
  const asked = [];
  const serve = (text, init) => async (url) => { asked.push(url); return new Response(text, init); };
  assert.equal(String(await fetchRules(pin, serve("the data"))), "the data");
  assert.deepEqual(asked, [rulesURL(pin)]);
  await assert.rejects(fetchRules(pin, serve("changed")), /isn't the file release-rules\.json names/);
  await assert.rejects(fetchRules(pin, serve("the data", { status: 404 })), /couldn't download .*: 404/);
});

test("a character of every class is made with the page's rules data", () => {
  const page = (rules) => SheetFile.embed(read("web/tome.html"), "rules-data", rules);
  const srd = Rules.load([{ name: "srd.jsonl", data: read("tests/data/srd-5.2.1.jsonl") }]);
  assert.equal(checkPage(page(srd), [1]), 12);
  assert.throws(() => checkPage(page(null)), /no classes/);
});
