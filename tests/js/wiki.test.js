"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { rewriteLinks } = require("../../scripts/md-links.js");

const root = path.join(__dirname, "..", "..");
const seen = (text) => {
  const hrefs = [];
  const out = rewriteLinks(text, (href) => { hrefs.push(href); return `<${href}>`; });
  return { out, hrefs };
};

test("links outside code are found, code in their text included", () => {
  const { out, hrefs } = seen("See [`make-sheet.js`](Making-sheets.md), [plain](Home.md#top), ![shot](images/a.png) and <img src=\"images/b.png\" alt=\"\">.");
  assert.deepEqual(hrefs, ["Making-sheets.md", "Home.md#top", "images/a.png", "images/b.png"]);
  assert.equal(out, "See [`make-sheet.js`](<Making-sheets.md>), [plain](<Home.md#top>), ![shot](<images/a.png>) and <img src=\"<images/b.png>\" alt=\"\">.");
  assert.deepEqual(seen("[a `code` b and `more`](x.md)").hrefs, ["x.md"]);
  assert.deepEqual(seen("[`a]b`](x.md)").hrefs, ["x.md"]); // a bracket inside the code doesn't end the text
});

test("links written in code are examples, left alone", () => {
  const text = "Write `[text](Page.md)` for a link, or `<img src=\"x.png\">`.\n\n```md\n[text](Other.md)\n```\n\nThen [real](Real.md).";
  const { out, hrefs } = seen(text);
  assert.deepEqual(hrefs, ["Real.md"]);
  assert.equal(out, text.replace("(Real.md)", "(<Real.md>)"));
});

test("the wiki build rewrites links with code in their text", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tome-wiki-"));
  try {
    execFileSync("node", [path.join(root, "scripts/wiki.js"), dir], { cwd: root, stdio: "pipe" });
    const page = (name) => fs.readFileSync(path.join(dir, `${name}.md`), "utf8");
    assert.match(page("Character-creation"), /\[`make-sheet\.js`\]\(Making-sheets\)/);
    assert.match(page("Rules-data"), /\[`examples\/homebrew\.jsonl`\]\(https:\/\/github\.com\/[^/]+\/[^/]+\/blob\/main\/examples\/homebrew\.jsonl\)/);
    assert.doesNotMatch(page("Getting-started"), /\]\(\.\.\//);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
