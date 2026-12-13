"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const MakeSheet = require("../../scripts/make-sheet.js");
const SheetFile = require("../../web/static/sheetfile.js");
const Rules = require("../../web/static/rules.js");

const root = path.join(__dirname, "..", "..");
const SRD = path.join(root, "tests/data/srd-5.2.1.jsonl");
const TEMPLATE = path.join(root, "web/tome.html"); // any tome.html will do; no build needed
const dirs = [];
const tmp = () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), "tome-make-sheet-")); dirs.push(d); return d; };
test.after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

// Runs the command; returns its exit status and what it printed.
function run(args) {
  const lines = [];
  const status = MakeSheet.main(args, { now: new Date(2026, 11, 12, 10, 0, 0), log: (s) => lines.push(s), error: (s) => lines.push(s) });
  return { status, out: lines.join("\n") };
}
// The choices --example prints, as an object.
function example(cls, ...more) {
  const write = process.stdout.write;
  let text = "";
  process.stdout.write = (s) => { text += s; return true; };
  try { assert.equal(MakeSheet.main(["--example", cls, ...more, "--rules", SRD]), 0); } finally { process.stdout.write = write; }
  return JSON.parse(text);
}

test("a party: one sheet per character, named as Save names them", () => {
  const dir = tmp();
  const party = path.join(dir, "party.jsonl");
  fs.writeFileSync(party, ["Fighter", "Cleric", "Rogue"].map((c) => JSON.stringify({ ...example(c), name: `${c} of the Road` })).join("\n") + "\n");
  const { status, out } = run([party, "--rules", SRD, "-o", path.join(dir, "out"), "--template", TEMPLATE]);
  assert.equal(status, 0, out);
  assert.deepEqual(fs.readdirSync(path.join(dir, "out")).sort(), ["cleric-of-the-road.html", "fighter-of-the-road.html", "rogue-of-the-road.html"]);
  const sheet = SheetFile.read(fs.readFileSync(path.join(dir, "out", "cleric-of-the-road.html"), "utf8"));
  assert.equal(sheet.character.classes[0].class, "Cleric");
  assert.equal(sheet.character.updated_at, "2026-12-12 10:00:00");
  assert.equal(sheet.history.versions[0].label, "Created");
  assert.ok(Rules.check(sheet.rules));
  // Again without --force: nothing is replaced.
  const again = run([party, "--rules", SRD, "-o", path.join(dir, "out"), "--template", TEMPLATE]);
  assert.equal(again.status, 1);
  assert.match(again.out, /party\.jsonl:1: .*fighter-of-the-road\.html already exists \(--force replaces it\)/);
  assert.equal(run([party, "--rules", SRD, "-o", path.join(dir, "out"), "--template", TEMPLATE, "--force"]).status, 0);
});

test("problems in any character: every one listed, nothing written", () => {
  const dir = tmp();
  const good = path.join(dir, "good.json"), bad = path.join(dir, "bad.jsonl");
  fs.writeFileSync(good, JSON.stringify(example("Wizard")));
  fs.writeFileSync(bad, [JSON.stringify({ ...example("Bard"), class: "Bart" }), '{"name": "A", "name": "B"}', "not json", "[1]",
    JSON.stringify(example("Wizard"))].join("\n"));
  const { status, out } = run([good, bad, "--rules", SRD, "-o", path.join(dir, "out"), "--template", TEMPLATE]);
  assert.equal(status, 1);
  assert.match(out, /bad\.jsonl:1: class: "Bart" isn't a class in the rules data \(did you mean "Bard"\?\)/);
  assert.match(out, /bad\.jsonl:2: key "name" appears twice/);
  assert.match(out, /bad\.jsonl:3: not JSON/);
  assert.match(out, /bad\.jsonl:4: want one character's choices, a JSON object/);
  assert.match(out, /bad\.jsonl:5: example-wizard\.html is also the sheet of good\.json: give the characters different names/);
  assert.match(out, /problems: no sheets written\./);
  assert.equal(fs.existsSync(path.join(dir, "out")), false);
});

test("--example gives choices that pass, for every SRD class", () => {
  for (const cls of ["Barbarian", "Bard", "Cleric", "Druid", "Fighter", "Monk", "Paladin", "Ranger", "Rogue", "Sorcerer", "Warlock", "Wizard"]) {
    const dir = tmp(), file = path.join(dir, "c.json");
    fs.writeFileSync(file, MakeSheet.pretty(example(cls)));
    const { status, out } = run([file, "--rules", SRD, "-o", dir, "--template", TEMPLATE]);
    assert.equal(status, 0, `${cls}: ${out}`);
  }
  assert.match(run(["--example", "Wizzard", "--rules", SRD]).out, /did you mean "Wizard"/);
});

test("--example --level gives a higher level character", () => {
  const choices = example("Cleric", "--level", "7");
  assert.equal(choices.level, 7);
  assert.ok(choices.subclass && choices.feats.length === 1);
  const dir = tmp(), file = path.join(dir, "c.json");
  fs.writeFileSync(file, MakeSheet.pretty(choices));
  assert.equal(run([file, "--rules", SRD, "-o", dir, "--template", TEMPLATE]).status, 0);
  const sheet = SheetFile.read(fs.readFileSync(path.join(dir, "example-cleric.html"), "utf8"));
  assert.deepEqual(sheet.character.classes.map((c) => c.level), [7]);
  assert.equal(run(["--example", "Cleric", "--level", "21", "--rules", SRD]).status, 2);
  assert.equal(run(["x.json", "--level", "3", "--rules", SRD]).status, 2); // --level is for --example
});

test("usage and rules data mistakes", () => {
  assert.equal(run([]).status, 2);
  assert.equal(run(["x.json"]).status, 2); // no rules
  assert.equal(run(["x.json", "--rules"]).status, 2);
  assert.equal(run(["x.json", "--rules", SRD, "--bogus"]).status, 2);
  const dir = tmp(), broken = path.join(dir, "broken.jsonl");
  fs.writeFileSync(broken, '{"kind":"source","title":"B","license":"x"}\n{"kind":"spel","name":"A"}\n');
  const r = run(["x.json", "--rules", broken]);
  assert.equal(r.status, 1);
  assert.match(r.out, /did you mean "spell"\?[\s\S]*The rules data has problems/);
  assert.equal(MakeSheet.sheetFilename("Ink & Quill!"), "ink-quill.html");
});
