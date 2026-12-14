#!/usr/bin/env node
"use strict";
// Builds the files a release publishes:
//
//   dist/tome.html            Tome with the SRD 5.2.1 rules data in it
//   dist/tome-no-rules.html   Tome without rules data
//
// The rules data comes from the release of StoneSongInn/srd-data that
// release-rules.json names. It is downloaded once (to build/rules/) and must
// have the SHA-256 written there, so a release can't change unless this
// repository does. Then a character of every class is made with it, as a
// check that this Tome and that data work together. No dependencies.
//
//   node scripts/release.js

const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const { execFileSync } = require("node:child_process");
const Rules = require("../web/static/rules.js");
const Create = require("../web/static/create.js");
const SheetFile = require("../web/static/sheetfile.js");

const root = path.join(__dirname, "..");
const sha256 = (data) => crypto.createHash("sha256").update(data).digest("hex");

// The pinned data file's path, downloaded if it isn't there already.
async function fetchRules(pin, dir) {
  const file = path.join(dir, path.basename(pin.name));
  try { if (sha256(fs.readFileSync(file)) === pin.sha256) return file; } catch (err) { if (err.code !== "ENOENT") throw err; }
  const res = await fetch(pin.url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`couldn't download ${pin.url}: ${res.status} ${res.statusText}`);
  const data = Buffer.from(await res.arrayBuffer());
  const got = sha256(data);
  if (got !== pin.sha256) throw new Error(`${pin.url} isn't the file release-rules.json names: its SHA-256 is ${got}, not ${pin.sha256}`);
  // Written beside it and moved into place, so it's never there half written.
  fs.mkdirSync(dir, { recursive: true });
  const part = `${file}.${process.pid}.part`;
  fs.writeFileSync(part, data, { flag: "wx" });
  fs.renameSync(part, file);
  return file;
}

// Makes a character of every class with the rules data in a built page, at
// the levels given, and returns how many. Throws on the first problem.
function checkPage(page, levels = [1, 5, 20]) {
  const rules = Rules.check(SheetFile.read(page).rules);
  const built = Rules.build(rules);
  if (!built.ref.classes?.length) throw new Error("the rules data has no classes");
  let made = 0;
  for (const { name } of built.ref.classes) {
    for (const level of levels) {
      const choices = Create.example(name, built, level);
      const problems = Create.problems(choices, built);
      if (problems.length) throw new Error(`${name} ${level}: ${problems[0]}`);
      const character = Create.character(choices, built);
      const sheet = SheetFile.read(SheetFile.page(page, { character, rules, history: SheetFile.created(character) }));
      if (sheet.character?.name !== character.name || !sheet.rules) throw new Error(`${name} ${level}: the sheet didn't keep its character and rules data`);
      made++;
    }
  }
  return made;
}

async function main() {
  const pin = JSON.parse(fs.readFileSync(path.join(root, "release-rules.json"), "utf8"));
  const rules = await fetchRules(pin, path.join(root, "build", "rules"));
  console.log(`rules data: ${pin.name} ${pin.version}, SHA-256 as pinned`);
  const build = (...args) => execFileSync(process.execPath, [path.join(root, "scripts", "build.js"), ...args], { stdio: "inherit" });
  const seeded = path.join(root, "dist", "tome.html");
  build("--rules", rules, seeded);
  build(path.join(root, "dist", "tome-no-rules.html"));
  console.log(`made ${checkPage(fs.readFileSync(seeded, "utf8"))} characters with it: no problems`);
}

if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });
module.exports = { fetchRules, checkPage };
