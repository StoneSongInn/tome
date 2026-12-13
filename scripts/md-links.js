"use strict";
// The links in Markdown text, for scripts/wiki.js: [text](target),
// ![alt](target) and <img src="target">, outside code. A link's text may
// itself hold code ([`make-sheet.js`](Making-sheets.md)); a link written in
// a code span or a fenced block is only an example, and is left alone.

// One pass, left to right: a code span is matched as a whole before
// anything in it can be read as a link, and a link's text takes code spans
// in as part of it.
const TOKEN = /`[^`\n]*`|(!?\[(?:[^\]`\n]|`[^`\n]*`)*\]\()([^)\s]+)(\))|(<img [^>]*src=")([^"]+)(")/g;

// Calls fix on each link's target and puts back what it returns.
function rewriteLinks(text, fix) {
  return text.split(/(```[\s\S]*?```)/).map((part, i) => (i % 2 ? part : part.replace(TOKEN,
    (m, open, href, close, imgOpen, src, imgClose) => (open ? open + fix(href) + close : imgOpen ? imgOpen + fix(src) + imgClose : m)))).join("");
}

module.exports = { rewriteLinks };
