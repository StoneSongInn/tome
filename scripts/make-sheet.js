#!/usr/bin/env node
"use strict";
// Makes Tome sheet files from character choices (docs/wiki/Character-creation.md)
// and rules data files: one character, or a whole party. No dependencies.
//
//   node scripts/make-sheet.js CHOICES... --rules FILE [--rules FILE] [-o DIR] [--force]
//   node scripts/make-sheet.js --example CLASS [--level N] --rules FILE     print choices to start from
//
// A choices file is one character (.json) or one per line (.jsonl). Each
// sheet is named as Save names it ("warden-of-the-road.html") and goes in DIR
// (the current folder by default). If any character has a problem, nothing
// is written. The page is dist/tome.html, built first if it's missing
// (--template FILE uses another copy of tome.html).

const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const Rules = require("../web/static/rules.js");
const Create = require("../web/static/create.js");
const SheetFile = require("../web/static/sheetfile.js");
const History = require("../web/static/history.js");

const root = path.join(__dirname, "..");
const USAGE = `usage: node scripts/make-sheet.js CHOICES... --rules FILE [--rules FILE] [-o DIR] [--force] [--template FILE]
       node scripts/make-sheet.js --example CLASS [--level N] --rules FILE`;

// A sheet's file name, as Save names it: "mira-thornfield.html".
const sheetFilename = (name) => `${name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "character"}.html`;

// Choices written one key a line, lists on the key's line: easy to edit.
const pretty = (choices) => `{\n${Object.entries(choices).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v).replace(/","/g, '", "')}`).join(",\n")}\n}\n`;

// readChoices returns [{where, choices}] and problems ("file:line: ...").
function readChoices(file) {
  const out = [], problems = [];
  const name = path.basename(file);
  let text;
  try { text = fs.readFileSync(file, "utf8"); } catch (err) { return { out, problems: [`${name}: can't read it: ${err.code || err.message}`] }; }
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const one = (where, src) => {
    let obj;
    try { obj = JSON.parse(src); } catch (err) { problems.push(`${where}: not JSON: ${err.message}`); return; }
    const twice = Rules.spec.structure(src);
    if (twice) problems.push(`${where}: ${twice}`);
    else if (obj === null || typeof obj !== "object" || Array.isArray(obj)) problems.push(`${where}: want one character's choices, a JSON object`);
    else out.push({ where, choices: obj });
  };
  if (file.toLowerCase().endsWith(".jsonl")) {
    text.split(/\r?\n/).forEach((line, i) => { if (line.trim()) one(`${name}:${i + 1}`, line); });
  } else one(name, text);
  return { out, problems };
}

function loadRules(files) {
  try {
    return { data: Rules.load(files.map((f) => ({ name: path.basename(f), data: fs.readFileSync(f) }))) };
  } catch (err) {
    if (err instanceof Rules.LoadError) return { problems: err.problems };
    if (err.code) return { problems: [`can't read a rules file: ${err.path || ""} ${err.code}`] };
    throw err;
  }
}

function template(file) {
  if (file) return fs.readFileSync(file, "utf8");
  const dist = path.join(root, "dist", "tome.html");
  if (!fs.existsSync(dist)) execFileSync(process.execPath, [path.join(root, "scripts", "build.js"), dist], { stdio: "ignore" });
  return fs.readFileSync(dist, "utf8");
}

function main(argv, { now = new Date(), log = console.log, error = console.error } = {}) {
  const inputs = [], rules = [];
  let outDir = ".", force = false, example = null, tpl = null, level = null;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => {
      if (i + 1 >= argv.length) throw new Error(`${a} needs a value`);
      return argv[++i];
    };
    try {
      if (a === "--rules") rules.push(value());
      else if (a === "-o" || a === "--out") outDir = value();
      else if (a === "--example") example = value();
      else if (a === "--template") tpl = value();
      else if (a === "--level") {
        level = Number(value());
        if (!Number.isInteger(level) || level < 1 || level > 20) throw new Error("--level is 1 to 20");
      }
      else if (a === "--force") force = true;
      else if (a === "-h" || a === "--help") { log(USAGE); return 0; }
      else if (a.startsWith("-")) throw new Error(`unknown option ${a}`);
      else inputs.push(a);
    } catch (err) { error(`${err.message}\n${USAGE}`); return 2; }
  }
  if (!rules.length || (!inputs.length && !example) || (inputs.length && example) || (level !== null && !example)) { error(USAGE); return 2; }

  const loaded = loadRules(rules);
  if (loaded.problems) { for (const p of loaded.problems) log(p); log("The rules data has problems: fix them first (node scripts/lint-data.js helps)."); return 1; }
  const built = Rules.build(loaded.data);

  if (example) {
    try { process.stdout.write(pretty(Create.example(example, built, level ?? 1))); return 0; } catch (err) {
      if (!(err instanceof Create.ChoiceError)) throw err;
      for (const p of err.problems) log(p);
      return 1;
    }
  }

  // Every character's problems, before anything is written.
  const problems = [], made = [];
  const stamp = History.stamp(now);
  for (const input of inputs) {
    const r = readChoices(input);
    problems.push(...r.problems);
    for (const { where, choices } of r.out) {
      const left = Create.problems(choices, built);
      if (left.length) { for (const p of left) problems.push(`${where}: ${p}`); continue; }
      const character = Create.character(choices, built, { now: stamp });
      const target = path.join(outDir, sheetFilename(character.name));
      const twin = made.find((m) => m.target === target);
      if (twin) problems.push(`${where}: ${path.basename(target)} is also the sheet of ${twin.where}: give the characters different names`);
      else if (fs.existsSync(target) && !force) problems.push(`${where}: ${target} already exists (--force replaces it)`);
      else made.push({ where, character, target });
    }
  }
  if (problems.length) {
    for (const p of problems) log(p);
    log(`${problems.length} problem${problems.length > 1 ? "s" : ""}: no sheets written.`);
    return 1;
  }
  const page = template(tpl);
  fs.mkdirSync(outDir, { recursive: true });
  for (const m of made) {
    fs.writeFileSync(m.target, SheetFile.page(page, { character: m.character, rules: loaded.data, history: SheetFile.created(m.character, now) }));
    log(`wrote ${m.target}`);
  }
  return 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { main, readChoices, sheetFilename, pretty };
