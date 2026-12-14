#!/usr/bin/env node
"use strict";
// Builds dist/tome.html: web/tome.html with its stylesheet and scripts
// inlined, so the one file is all of Tome. No dependencies.
//
//   node scripts/build.js [--rules FILE]... [--rules-stdin NAME] [out.html]
//
// --rules puts rules data files (docs/data-format.md) in the page, checked
// as Tome checks them: the start screen then offers them without choosing a
// file. The page carries the files' attribution; their license applies to it.
// --rules-stdin reads one more from standard input, as the file NAME.

const fs = require("node:fs");
const path = require("node:path");
const Rules = require("../web/static/rules.js");
const SheetFile = require("../web/static/sheetfile.js");

const root = path.join(__dirname, "..");
const web = path.join(root, "web");

const USAGE = "usage: node scripts/build.js [--rules FILE]... [--rules-stdin NAME] [out.html]";
const stop = (message, code) => { console.error(message); process.exit(code); };
const rulesFiles = [], outs = [];
let stdinName = null;
for (let i = 2; i < process.argv.length; i++) {
  const a = process.argv[i];
  if (a === "--rules") {
    if (!process.argv[i + 1]) stop(`--rules needs a file\n${USAGE}`, 2);
    rulesFiles.push(process.argv[++i]);
  } else if (a === "--rules-stdin") {
    if (!process.argv[i + 1] || stdinName) stop(`--rules-stdin needs one name\n${USAGE}`, 2);
    stdinName = process.argv[++i];
  } else if (a.startsWith("-")) stop(`unknown option ${a}\n${USAGE}`, 2);
  else outs.push(a);
}
if (outs.length > 1) stop(USAGE, 2);
const out = path.resolve(outs[0] || path.join(root, "dist", "tome.html"));

let rules = null;
if (rulesFiles.length || stdinName) {
  try {
    const files = rulesFiles.map((f) => ({ name: path.basename(f), data: fs.readFileSync(f) }));
    if (stdinName) files.push({ name: path.basename(stdinName), data: fs.readFileSync(0) });
    rules = Rules.load(files);
  } catch (err) {
    if (err instanceof Rules.LoadError) stop(err.message, 1);
    if (err.code) stop(`can't read a rules file: ${err.path || ""} ${err.code}`, 1);
    throw err;
  }
}

let page = fs.readFileSync(path.join(web, "tome.html"), "utf8");
const read = (rel) => fs.readFileSync(path.join(web, rel), "utf8");

// A script or style can't contain its own closing tag.
const safe = (text, tag) => {
  const re = new RegExp(`</${tag}`, "gi");
  if (re.test(text)) throw new Error(`${tag} content contains </${tag}`);
  return text;
};

let styles = 0, scripts = 0;
page = page.replace(/<link rel="stylesheet" href="(static\/[a-z-]+\.css)">/g, (_, rel) => {
  styles++;
  return `<style>\n${safe(read(rel), "style")}</style>`;
});
page = page.replace(/<script src="(static\/[a-z-]+\.js)"><\/script>/g, (_, rel) => {
  scripts++;
  return `<script>\n${safe(read(rel), "script")}</script>`;
});
if (/\b(src|href)="static\//.test(page)) throw new Error("a static/ reference was left in the page");

// Nothing in the page may load anything from anywhere: its code and styles
// are inline, images (the portrait) are data: or blob: URLs. A sheet file is
// a copy of this page, so it keeps the policy, and a sheet someone sends you
// can't make your browser contact a server.
const CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; " +
  "base-uri 'none'; form-action 'none'";
const charset = '<meta charset="utf-8">';
if (!page.includes(charset)) throw new Error("no <meta charset> to put the security policy after");
page = page.replace(charset, `${charset}\n<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
if (!styles || !scripts) throw new Error("no stylesheet or scripts found to inline");
if (rules) page = SheetFile.embed(page, "rules-data", rules);

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, page);
console.log(`wrote ${path.relative(process.cwd(), out) || out} (${Math.round(page.length / 1024)} KB, ${scripts} scripts, ${styles} stylesheet, ` +
  `${rules ? `rules data: ${rules.sources.map((s) => s.title).join(", ")}` : "no rules data"})`);
