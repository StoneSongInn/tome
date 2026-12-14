#!/usr/bin/env node
"use strict";
// Builds the files a release publishes:
//
//   dist/tome.html            Tome with the SRD 5.2.1 rules data in it
//   dist/tome-no-rules.html   Tome without rules data
//
// The rules data comes from the release of StoneSongInn/srd-data that
// release-rules.json names. It must have the SHA-256 written there, so a release can't change unless this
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
const pin = require("../release-rules.json");

const root = path.join(__dirname, "..");

// Where the pinned data is. Only srd-data's releases: the pin chooses which.
function rulesURL({ name, version }) {
  if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error(`release-rules.json: version ${JSON.stringify(version)} isn't like "v1.0.0"`);
  if (!/^[a-z0-9][a-z0-9.-]*\.jsonl$/.test(name)) throw new Error(`release-rules.json: name ${JSON.stringify(name)} isn't a .jsonl file name`);
  return `https://github.com/StoneSongInn/srd-data/releases/download/${version}/${name}`;
}

// The pinned data, downloaded and checked. It stays in memory, so what is
// built in is what was checked. (get stands in for fetch in the tests.)
async function fetchRules(pin, get = fetch) {
  const url = rulesURL(pin);
  const res = await get(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`couldn't download ${url}: ${res.status} ${res.statusText}`);
  const data = Buffer.from(await res.arrayBuffer());
  const got = crypto.createHash("sha256").update(data).digest("hex");
  if (got !== pin.sha256) throw new Error(`${url} isn't the file release-rules.json names: its SHA-256 is ${got}, not ${pin.sha256}`);
  return data;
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
  const rules = await fetchRules(pin);
  console.log(`rules data: ${pin.name} ${pin.version}, SHA-256 as pinned`);
  const build = (args, input = "") => execFileSync(process.execPath, [path.join(root, "scripts", "build.js"), ...args], { input, stdio: ["pipe", "inherit", "inherit"] });
  const seeded = path.join(root, "dist", "tome.html");
  build(["--rules-stdin", pin.name, seeded], rules);
  build([path.join(root, "dist", "tome-no-rules.html")]);
  console.log(`made ${checkPage(fs.readFileSync(seeded, "utf8"))} characters with it: no problems`);
}

if (require.main === module) main().catch((err) => { console.error(err.message); process.exitCode = 1; });
module.exports = { rulesURL, fetchRules, checkPage };
