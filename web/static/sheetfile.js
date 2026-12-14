"use strict";

/* Tome sheet files: a copy of tome.html with three JSON documents filled
 * in, the character, its rules data and its history.
 *
 *   SheetFile.page(template, {character, rules, history})
 *       the HTML of a sheet file. template is tome.html (any sheet file
 *       will do: its documents are replaced); history is the list of
 *       versions, newest first, as History keeps it.
 *   SheetFile.embed(page, id, value)
 *       the page with one of its documents ("rules-data") replaced.
 *   SheetFile.created(character, now)
 *       a new character's history: one version, labelled "Created".
 *   SheetFile.read(text)
 *       the three documents of a sheet file (in Node; the page reads files
 *       with DOMParser instead).
 *
 * Save in the page, the creation wizard and scripts/make-sheet.js all write
 * sheets this way.
 */

const SheetFile = (() => {
  const H = typeof module !== "undefined" && module.exports ? require("./history.js") : History;
  const IDS = ["character-data", "rules-data", "history-data"];
  const CLOSE = "</" + "script>"; // written whole, it would end this script once inlined
  const escapeHTML = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const block = (id) => new RegExp(`(<script id="${id}" type="application/json">)[\\s\\S]*?(${CLOSE})`);

  // JSON escapes "<", so nothing in it can close the <script> it sits in.
  function embed(page, id, value) {
    const json = JSON.stringify(value ?? null).replace(/</g, "\\u003c");
    if (!block(id).test(page)) throw new Error(`the page has no ${id} block: it isn't tome.html`);
    return page.replace(block(id), (_, open, close) => open + json + close);
  }

  function page(template, { character, rules = null, history = [] }) {
    let out = embed(template, "character-data", character);
    out = embed(out, "rules-data", rules);
    out = embed(out, "history-data", H.toFile(history));
    return out.replace(/<title>[^<]*<\/title>/, () => `<title>${escapeHTML(character?.name || "Character")} — Tome</title>`);
  }

  const created = (character, now = new Date()) => H.record([], character, "Created", now);

  function read(text) {
    const get = (id) => {
      const m = block(id).exec(text);
      return m ? JSON.parse(text.slice(m.index + m[1].length, m.index + m[0].length - CLOSE.length) || "null") : null;
    };
    const [character, rules, history] = IDS.map(get);
    return { character, rules, history };
  }

  return { page, embed, created, read, IDS };
})();

if (typeof module !== "undefined" && module.exports) module.exports = SheetFile;
