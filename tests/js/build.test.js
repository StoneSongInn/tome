"use strict";
// scripts/build.js: tome.html on its own, and with rules data in it.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const SheetFile = require("../../web/static/sheetfile.js");

const root = path.join(__dirname, "../..");
const SRD = path.join(root, "tests/data/srd-5.2.1.jsonl");
const HOMEBREW = path.join(root, "examples/homebrew.jsonl");

function build(t, ...args) { return buildWith(t, undefined, ...args); }

function buildWith(t, input, ...args) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tome-build-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const out = path.join(dir, "tome.html");
  const run = spawnSync(process.execPath, [path.join(root, "scripts/build.js"), ...args, out], { encoding: "utf8", input });
  return { ...run, page: fs.existsSync(out) ? fs.readFileSync(out, "utf8") : null };
}

test("without --rules the page has no rules data", (t) => {
  const { status, page } = build(t);
  assert.equal(status, 0);
  assert.deepEqual(SheetFile.read(page), { character: null, rules: null, history: null });
});

test("--rules puts checked rules data in the page, with its attribution", (t) => {
  const { status, page, stdout } = build(t, "--rules", SRD, "--rules", HOMEBREW);
  assert.equal(status, 0);
  assert.match(stdout, /rules data: SRD 5\.2\.1, Example homebrew/);
  const { character, rules, history } = SheetFile.read(page);
  assert.equal(character, null); // still the start screen
  assert.equal(history, null);
  assert.deepEqual(rules.sources.map((s) => s.title), ["SRD 5.2.1", "Example homebrew"]);
  assert.match(rules.sources[0].attribution, /System Reference Document 5\.2\.1/);
  assert.match(page, /<title>Tome<\/title>/);
});

test("--rules-stdin reads a file from standard input", (t) => {
  const { status, page } = buildWith(t, fs.readFileSync(SRD), "--rules-stdin", "srd-5.2.1.jsonl");
  assert.equal(status, 0);
  assert.equal(page, build(t, "--rules", SRD).page);
  const bad = buildWith(t, "{}", "--rules-stdin", "bad.jsonl");
  assert.equal(bad.status, 1);
  assert.equal(bad.page, null);
});

test("bad rules data or arguments stop the build, and nothing is written", (t) => {
  const bad = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tome-bad-")), "bad.jsonl");
  t.after(() => fs.rmSync(path.dirname(bad), { recursive: true, force: true }));
  fs.writeFileSync(bad, '{"kind":"source","title":"T","license":"none"}\n{"kind":"spell","name":"X","level":12}\n');
  for (const [args, status, message] of [
    [["--rules", bad], 1, /bad\.jsonl line 2: .*not between 0 and 9/],
    [["--rules", `${bad}.missing`], 1, /can't read a rules file: .*ENOENT/],
    [["--rule", SRD], 2, /unknown option --rule/],
  ]) {
    const r = build(t, ...args);
    assert.equal(r.status, status);
    assert.match(r.stderr, message);
    assert.equal(r.page, null);
  }
});
