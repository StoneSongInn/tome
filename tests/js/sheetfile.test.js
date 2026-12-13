"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const SheetFile = require("../../web/static/sheetfile.js");
const History = require("../../web/static/history.js");
const Rules = require("../../web/static/rules.js");

const root = path.join(__dirname, "..", "..");
const template = fs.readFileSync(path.join(root, "web/tome.html"), "utf8");
const rules = Rules.load([{ name: "homebrew.jsonl", data: fs.readFileSync(path.join(root, "examples/homebrew.jsonl")) }]);
const character = { id: "c1", name: "Ink & <Quill>", notes: "</script><script>alert(1)</script>", str: 10 };

// What Save wrote before sheetfile.js (sheet.js's standalonePage), kept to
// show the page is written exactly as it was.
function before(page, c, r, history) {
  const escapeHTML = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[x]);
  const embed = (p, id, value) => {
    const json = JSON.stringify(value ?? null).replace(/</g, "\\u003c");
    return p.replace(new RegExp(`(<script id="${id}" type="application/json">)[\\s\\S]*?(${"</" + "script>"})`), (_, open, close) => open + json + close);
  };
  let out = embed(page, "character-data", c);
  out = embed(out, "rules-data", r);
  out = embed(out, "history-data", History.toFile(history));
  return out.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHTML(c.name || "Character")} — Tome</title>`);
}

test("a sheet file is written as Save always wrote it", () => {
  const history = History.record([], character, "Long rest", new Date(2026, 11, 12, 9, 30));
  const page = SheetFile.page(template, { character, rules, history });
  assert.equal(page, before(template, character, rules, history));
  assert.match(page, /<title>Ink &amp; &lt;Quill&gt; — Tome<\/title>/);
  assert.equal(page.match(/<\/script>/g).length, template.match(/<\/script>/g).length); // nothing in the data closes a script
  // Writing a sheet file again (as Save does with its own page) replaces its data.
  const again = SheetFile.page(page, { character: { ...character, str: 12 }, rules, history });
  assert.equal(SheetFile.read(again).character.str, 12);
});

test("a sheet file reads back as it was written, and passes the checks", () => {
  const now = new Date(2026, 11, 12, 10, 0, 0);
  const history = SheetFile.created(character, now);
  assert.deepEqual(history.map((v) => [v.version, v.label, v.saved_at]), [[1, "Created", "2026-12-12 10:00:00"]]);
  const back = SheetFile.read(SheetFile.page(template, { character, rules, history }));
  assert.deepEqual(back.character, character);
  assert.deepEqual(Rules.build(Rules.check(back.rules)), Rules.build(rules));
  assert.deepEqual(History.fromFile(back.history), history);
});

test("only tome.html can be written into", () => {
  assert.throws(() => SheetFile.page("<html></html>", { character }), /no character-data block: it isn't tome.html/);
  assert.deepEqual(SheetFile.read("<html></html>"), { character: null, rules: null, history: null });
});
