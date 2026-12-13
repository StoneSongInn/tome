"use strict";

/* Tome's Level up dialog: one more level for the character on the sheet,
 * in a class it has or a new one. Every rule and check is create.js's
 * (levelOptions and levelUp); this file only asks and shows. Nothing
 * changes until Level up, and then it's one undo step whose label becomes
 * the next saved version's.
 *
 * Also the Check choices dialog: the character rebuilt from the choices it
 * keeps (create.js's rebuild and compare), and where the sheet differs.
 *
 * Uses sheet.js's helpers (h, simpleDialog, toast, labelEdit, replaceState,
 * REF, OFFLINE, state). Only openLevelUp and openCheckChoices are global:
 * the page's scripts share one scope.
 */

const openLevelUp = (() => {
const ABILITY_LABEL = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };

return function openLevelUp() {
  if (!REF?.classes?.length) { toast("Levelling up needs rules data with classes: choose rules data files on the Settings page or the start screen."); return; }
  const built = { ref: REF, offline: OFFLINE };
  const mine = state.classes.filter((c) => c.class);
  if (!mine.length) { toast("Choose the character's first class on the Character page, or make the character with Make a character…."); return; }
  $$("dialog[open]").forEach((d) => d.close());
  const { body, head, show } = simpleDialog("levelup-dialog", "Level up");
  const L = { class: mine.length === 1 ? classRefName(mine[0].class) : "" }; // the choices, as Create.levelUp reads them

  const set = (k, v) => { if (v === "" || v == null || (Array.isArray(v) && !v.length)) delete L[k]; else L[k] = v; };
  const listOf = (k) => L[k] || [];
  const toggle = (k, v, on) => set(k, on ? [...listOf(k), v] : listOf(k).filter((x) => x !== v));
  function classRefName(name) { return (REF.classes || []).find((c) => lc(c.name) === lc(name))?.name || name; }

  const radio = (group, value, checked, label, onchange, extra = null) => h("label", { class: "wiz-choice" },
    h("input", { type: "radio", name: group, value, checked, onchange }), h("span", {}, h("b", {}, label), extra ? h("span", { class: "muted" }, extra) : null));
  const check = (value, checked, label, onchange, extra = null) => h("label", { class: "wiz-choice" },
    h("input", { type: "checkbox", value, checked, onchange }), h("span", {}, h("b", {}, label), extra ? h("span", { class: "muted" }, extra) : null));
  const select = (label, values, current, onchange, blank = "Choose…") => h("label", { class: "wiz-field" }, h("span", {}, label),
    h("select", { onchange: (e) => onchange(e.target.value) }, h("option", { value: "" }, blank),
      ...values.map((v) => { const [value, text] = Array.isArray(v) ? v : [v, v]; return h("option", { value, selected: value === current }, text); })));
  const counted = (n, chosen, what) => h("p", { class: chosen === n ? "hint" : "hint warn-soft" }, `Choose ${n} ${what}${n === 1 ? "" : "s"}: ${chosen} chosen.`);
  const many = (k, opt, title, what, extra = () => null) => (opt.count ? h("fieldset", { class: "wiz-group" }, h("legend", {}, title), counted(opt.count, listOf(k).length, what),
    h("div", { class: opt.from.length > 14 ? "wiz-grid lu-scroll" : "wiz-grid" }, ...opt.from.map((n) => check(n, listOf(k).includes(n), n, (e) => { toggle(k, n, e.target.checked); render(); }, extra(n))))) : null);
  const spellNote = (n) => { const sp = REF.spells?.find((x) => x.name === n); return sp?.level ? ` level ${sp.level}` : null; };
  const need = (p) => `${p.need.map((a) => a.toUpperCase()).join(p.either ? " or " : " and ")} 13`;

  function render() {
    const total = mine.reduce((n, c) => n + (Number(c.level) || 0), 0);
    const out = [head, h("p", { class: "hint" }, `Character level ${total} → ${total + 1}. Choose the class to take a level in; only what that level brings is asked.`)];
    // The class: one the character has, or a new one.
    const others = (REF.classes || []).filter((c) => !mine.some((m) => lc(m.class) === lc(c.name)));
    const isNew = L.class && !mine.some((m) => lc(m.class) === lc(L.class));
    out.push(h("fieldset", { class: "wiz-group" }, h("legend", {}, "Class"),
      h("div", { class: "wiz-list", role: "radiogroup", "aria-label": "Class" },
        ...mine.map((c) => radio("lu-class", c.class, lc(L.class || "") === lc(c.class), `${c.class} ${c.level} → ${(Number(c.level) || 0) + 1}`,
          () => choose(classRefName(c.class)), ` d${(REF.classes.find((x) => lc(x.name) === lc(c.class)) || {}).hit_die || "?"} hit die`))),
      others.length ? select("Or multiclass into a new class", others.map((c) => {
        const p = Create.levelOptions(state, built, c.name)?.prerequisites?.find((x) => x.class === c.name);
        return [c.name, `${c.name}${p?.need.length ? ` (${need(p)})` : ""}`];
      }), isNew ? L.class : "", (v) => choose(v || (mine.length === 1 ? classRefName(mine[0].class) : ""))) : null));

    const lv = L.class ? Create.levelOptions(state, built, L.class) : null;
    if (lv) {
      if (lv.prerequisites) {
        out.push(h("p", { class: lv.prerequisites.every((p) => p.ok) ? "hint" : "hint warn-soft" },
          "Multiclassing needs 13 in the primary abilities of every class: ",
          lv.prerequisites.map((p) => `${p.class} ${p.need.length ? need(p) : "(none)"} ${p.ok ? "✓" : "✗"}`).join(" · "), "."));
      }
      if (!lv.problems.length) out.push(...sections(lv));
    }

    // What it comes to.
    const r = L.class ? Create.levelUp(state, L, built) : { problems: ["class: choose a class"] };
    out.push(r.problems.length
      ? h("div", { class: "lu-left" }, h("h3", {}, "Still to choose"), h("ul", { class: "wiz-problems" }, ...r.problems.map((p) => h("li", {}, p))))
      : h("div", { class: "lu-changes" }, h("h3", {}, "This level brings"), h("ul", { class: "wiz-problems" }, ...r.changes.map((c) => h("li", {}, c)))));
    out.push(h("div", { class: "wiz-nav" },
      h("button", { type: "button", class: "primary", id: "lu-apply", disabled: r.problems.length > 0, onclick: () => apply(r) }, "Level up"),
      h("button", { type: "button", id: "lu-cancel", onclick: () => $("#levelup-dialog").close() }, "Cancel")));
    const scroll = body.scrollTop;
    body.replaceChildren(...out.filter(Boolean));
    body.scrollTop = scroll;
  }

  function sections(lv) {
    const out = [];
    const ref = REF.classes.find((c) => c.name === lv.class);
    // Hit points.
    const con = abilityMod("con");
    const rolled = L.hp_method === "rolled";
    out.push(h("fieldset", { class: "wiz-group" }, h("legend", {}, "Hit points"),
      h("div", { class: "wiz-row" },
        radio("lu-hp", "fixed", !rolled, `Fixed: ${lv.hitDie / 2 + 1}`, () => { set("hp_method", null); set("hp_roll", null); render(); }, ` (half the d${lv.hitDie} + 1)`),
        radio("lu-hp", "rolled", rolled, "Roll", () => { set("hp_method", "rolled"); render(); }, ` a d${lv.hitDie}`)),
      rolled ? h("div", { class: "wiz-row" },
        h("label", { class: "wiz-field" }, h("span", {}, `d${lv.hitDie} roll`), h("input", { type: "number", id: "lu-roll", min: "1", max: String(lv.hitDie), value: L.hp_roll ?? "",
          onchange: (e) => { set("hp_roll", e.target.value === "" ? null : Math.trunc(Number(e.target.value))); render(); } })),
        h("button", { type: "button", id: "lu-roll-die", onclick: () => { set("hp_roll", 1 + Math.floor(Math.random() * lv.hitDie)); render(); } }, `Roll d${lv.hitDie}`)) : null,
      h("p", { class: "hint" }, `Plus your Constitution modifier (${signed(con)}), at least 1 in all.`)));
    // Subclass.
    if (lv.subclasses.length) {
      out.push(h("fieldset", { class: "wiz-group" }, h("legend", {}, lv.subclassTitle),
        select(lv.subclassTitle, lv.subclasses, L.subclass, (v) => { set("subclass", v); render(); })));
    }
    // The feat and its increases.
    if (lv.feat) {
      const inc = L.feat ? Create.options(built).increases(L.feat) : { count: 0, from: [] };
      const raises = listOf("improvements");
      out.push(h("fieldset", { class: "wiz-group" }, h("legend", {}, `${lv.feat.categoryName} feat`),
        select("Feat", lv.feat.from, L.feat, (v) => { set("feat", v); set("improvements", null); set("proficiencies", null); render(); }),
        inc.count ? h("div", { class: "wiz-row lu-raises" }, ...Array.from({ length: inc.count }, (_, j) =>
          select("+1", inc.from.map((a) => [a, `${ABILITY_LABEL[a]} (${state[a]})`]), raises[j], (v) => {
            const next = Array.from({ length: inc.count }, (_, i) => (i === j ? v : raises[i]) || null);
            set("improvements", next.every(Boolean) ? next : next.filter(Boolean)); render();
          }))) : null,
        inc.count === 2 ? h("p", { class: "hint" }, "Choose the same ability twice for +2.") : null,
        L.feat && OFFLINE?.refs?.[`feats/${lc(L.feat)}`]?.text
          ? h("details", { class: "wiz-text" }, h("summary", {}, "Rules text"), h("div", {}, OFFLINE.refs[`feats/${lc(L.feat)}`].text)) : null));
      // Skills or tools of your choice the feat gives (Skilled).
      const known = [...state.skills.map((s) => s.skill), ...state.proficiencies.filter((p) => p.kind === "tool").map((p) => p.name)];
      const pc = L.feat ? Create.options(built).proficiencyChoice(L.feat, known) : null;
      if (pc) {
        const n = pc.count, got = listOf("proficiencies").length;
        out.push(h("fieldset", { class: "wiz-group lu-proficiencies" }, h("legend", {}, `${pc.feat}: proficiencies`),
          h("p", { class: got === n ? "hint" : "hint warn-soft" }, `Choose ${n} skill${n === 1 ? "" : "s"} or tool${n === 1 ? "" : "s"}: ${got} chosen.`),
          h("div", { class: "wiz-grid lu-scroll" }, ...pc.from.map((x) => check(x, listOf("proficiencies").includes(x), x, (e) => { toggle("proficiencies", x, e.target.checked); render(); })))));
      }
    }
    out.push(many("cantrips", lv.cantrips, "New cantrips", "cantrip"));
    // The new spell level first: those are what the level adds.
    const spellLevel = (n) => REF.spells?.find((x) => x.name === n)?.level ?? 0;
    const spells = { ...lv.spells, from: [...lv.spells.from].sort((a, b) => spellLevel(b) - spellLevel(a) || a.localeCompare(b)) };
    out.push(many("spells", spells, `New ${ref.name} spells${lv.spells.maxSpell > 1 ? ` (level 1 to ${lv.spells.maxSpell})` : ""}`, "spell", spellNote));
    out.push(many("masteries", lv.masteries, "Weapon Mastery", "weapon", (n) => REF.items?.find((i) => i.name === n)?.mastery || null));
    out.push(many("skill", lv.skill, `${ref.name} skill`, "skill"));
    return out;
  }

  function choose(cls) {
    for (const k of Object.keys(L)) delete L[k];
    if (cls) L.class = cls;
    render();
  }

  function apply(r) {
    const lv = Create.levelOptions(state, built, L.class);
    labelEdit(`Level ${lv.total} (${lv.class} ${lv.level})`);
    replaceState(r.character, true);
    $("#levelup-dialog").close();
    toast(`Levelled up: ${r.changes.join("; ")}.`, 9000);
  }

  render();
  show();
  $("#levelup-dialog input, #levelup-dialog select")?.focus();
};
})();

// The sheet against what its choices give. A difference isn't always wrong,
// so this only lists them.
function openCheckChoices() {
  document.querySelectorAll("dialog[open]").forEach((d) => d.close());
  const { body, head, show } = simpleDialog("check-dialog", "Check against choices");
  const p = (text, cls = "hint") => h("p", { class: cls }, text);
  const list = (items) => h("ul", { class: "wiz-problems" }, ...items.map((t) => h("li", {}, t)));
  const unchecked = "Hit points, items, money, spells and conditions aren't checked: they change in play.";
  let content;
  if (!state.build) {
    content = [p("This character has no choices kept, so there's nothing to check against. Only a character made with Make a character… (or from a choices file) keeps them, and levels taken with Level up… are added to them.")];
  } else if (!REF?.classes?.length) {
    content = [p("Checking needs the rules data the character was made with: choose rules data files on the Settings page.")];
  } else {
    const built = { ref: REF, offline: OFFLINE };
    const r = Create.rebuild(state, built);
    const levels = state.build.levels.length;
    const kept = `Made from its choices${levels ? `, then ${levels} level${levels === 1 ? "" : "s"} with Level up` : ""}.`;
    if (r.problems.length) {
      content = [p(`${kept} The choices no longer pass the rules data on this sheet, so it can't be rebuilt:`, "warn-line"), list(r.problems),
        p("Rules data that changed, or homebrew that isn't loaded, would do this.")];
    } else {
      const diffs = Create.compare(state, r.character, built);
      content = diffs.length
        ? [p(`${kept} ${diffs.length} difference${diffs.length === 1 ? "" : "s"} from what the choices give:`), list(diffs.map((x) => x.text)),
          p(`A difference isn't always wrong: a magic item, a feature the rules data doesn't cover, or the DM may explain it. ${unchecked}`)]
        : [h("p", { class: "check-ok" }, "✓ Matches its choices."),
          p(`${kept} Origin, classes, scores, maximum HP, speed, saving throws, skills, proficiencies, feats and limited uses all agree. ${unchecked}`)];
    }
  }
  body.replaceChildren(head, h("div", { class: "check-body" }, ...content));
  show();
}
