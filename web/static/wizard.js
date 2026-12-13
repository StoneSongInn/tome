"use strict";

/* Tome's character creation wizard, on the start screen: step by step from
 * rules data to a finished level 1 character. Every rule and check is
 * create.js's; this file only asks and shows. Nothing is made until Create:
 * until then the choices live in this page.
 *
 * Uses sheet.js's helpers (h, toast, startSheet, save, localNow). Only
 * openWizard is global: the page's scripts share one scope.
 */

const openWizard = (() => {
const WIZARD_STEPS = [
  { id: "class", title: "Class", keys: ["class"] },
  { id: "origin", title: "Origin", keys: ["background", "species", "lineage", "size", "languages"] },
  { id: "abilities", title: "Ability scores", keys: ["abilities", "str", "dex", "con", "int", "wis", "cha", "plus_2", "plus_1"] },
  { id: "skills", title: "Skills", keys: ["skills", "masteries"] },
  { id: "equipment", title: "Equipment", keys: ["class_equipment", "background_equipment", "equipment_picks"] },
  { id: "spells", title: "Spells", keys: ["cantrips", "spells"] },
  { id: "details", title: "Details", keys: ["name", "player", "alignment", "personality", "ideals", "bonds", "flaws", "appearance", "backstory"] },
  { id: "review", title: "Review", keys: [] },
];
const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
const ABILITY_LABEL = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
const ALIGNMENTS = ["Lawful Good", "Neutral Good", "Chaotic Good", "Lawful Neutral", "Neutral", "Chaotic Neutral", "Lawful Evil", "Neutral Evil", "Chaotic Evil"];

// The choice a problem is about: "skills: choose 2…" -> "skills".
const problemKey = (p) => /^([a-z_0-9]+)[:/,]/.exec(p)?.[1] ?? "";
const stepOfProblem = (p) => WIZARD_STEPS.find((s) => s.keys.includes(problemKey(p)))?.id ?? "review";

// openWizard replaces the start screen's cards with the wizard; Cancel puts
// them back as they were (the rules data chosen stays chosen).
return function openWizard({ rules, name = "" }) {
  const start = $("#start");
  const cards = [...start.children];
  const footer = cards.find((el) => el.matches("footer.legal")); // the rules data's attribution: kept on screen, and the sheet takes it
  const built = Rules.build(rules);
  const opts = Create.options(built);
  const refText = (kind, n) => built.offline?.refs?.[`${kind}/${n}`.toLowerCase()]?.text || "";
  const W = { name: name.trim(), abilities: "standard_array" }; // the choices, as create.js reads them
  const picks = {}; // equipment picks by entry ("class:0"), in the order they're asked
  let step = "class";

  const set = (k, v) => { if (v === "" || v == null || (Array.isArray(v) && !v.length)) delete W[k]; else W[k] = v; };
  const listOf = (k) => W[k] || [];
  const toggle = (k, v, on) => set(k, on ? [...listOf(k), v] : listOf(k).filter((x) => x !== v));
  const syncPicks = () => set("equipment_picks", Object.keys(picks).sort(byEntry).map((k) => picks[k]).filter(Boolean));
  const byEntry = (a, b) => {
    const [oa, ia] = a.split(":"), [ob, ib] = b.split(":");
    return oa === ob ? ia - ib : oa === "class" ? -1 : 1;
  };

  // Changing an earlier choice clears the later ones it makes wrong, and says so.
  function change(k, v) {
    const before = { ...W };
    set(k, v);
    const cleared = [];
    const clear = (...keys) => { for (const key of keys) if (before[key] !== undefined && W[key] !== undefined) { delete W[key]; cleared.push(key); } };
    const clearPicks = (owner) => { for (const p of Object.keys(picks)) if (p.startsWith(owner + ":")) delete picks[p]; syncPicks(); };
    if (k === "class" && before.class !== W.class) { clear("skills", "masteries", "class_equipment", "cantrips", "spells"); clearPicks("class"); }
    if (k === "background" && before.background !== W.background) {
      clear("plus_2", "plus_1", "background_equipment"); clearPicks("background");
      const known = opts.skills(W.class, W.background).known.map(lc);
      if (listOf("skills").some((s) => known.includes(lc(s)))) { set("skills", listOf("skills").filter((s) => !known.includes(lc(s)))); cleared.push("skills"); }
    }
    if (k === "species" && before.species !== W.species) clear("lineage", "size", "languages");
    if (k === "abilities" && before.abilities !== W.abilities) clear(...ABILITY_KEYS);
    if (cleared.length) {
      const names = [...new Set(cleared.map((c) => (ABILITY_KEYS.includes(c) ? "ability scores" : c.replace(/_/g, " "))))];
      toast(`Changed ${k.replace(/_/g, " ")}: cleared ${names.join(", ")}. Choose again.`, 6000);
    }
    render();
  }

  const casts = () => { const s = W.class ? opts.spells(W.class) : null; return !!s && (s.cantrips > 0 || s.prepared > 0); };
  const steps = () => WIZARD_STEPS.filter((s) => s.id !== "spells" || casts());
  const problems = () => Create.problems(W, built);

  // ---------------------------------------------------------------- pieces
  const radio = (group, value, checked, label, onchange, extra = null) => h("label", { class: "wiz-choice" },
    h("input", { type: "radio", name: group, value, checked, onchange }), h("span", {}, h("b", {}, label), extra ? h("span", { class: "muted" }, extra) : null));
  const check = (value, checked, label, onchange, extra = null, disabled = false) => h("label", { class: "wiz-choice" },
    h("input", { type: "checkbox", value, checked, disabled, onchange }), h("span", {}, h("b", {}, label), extra ? h("span", { class: "muted" }, extra) : null));
  const select = (label, values, current, onchange, blank = "Choose…") => h("label", { class: "wiz-field" }, h("span", {}, label),
    h("select", { onchange: (e) => onchange(e.target.value) }, h("option", { value: "" }, blank),
      ...values.map((v) => { const [value, text] = Array.isArray(v) ? v : [v, v]; return h("option", { value, selected: value === current }, text); })));
  const rulesText = (text) => (text ? h("details", { class: "wiz-text" }, h("summary", {}, "Rules text"), h("div", {}, text)) : null);
  const counted = (n, chosen, what) => h("p", { class: chosen === n ? "hint" : "hint warn-soft" }, `Choose ${n} ${what}${n === 1 ? "" : "s"}: ${chosen} chosen.`);
  const listText = (xs) => xs.map((x) => capitalize(String(x))).join(", ");
  const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ---------------------------------------------------------------- steps
  const render_ = {
    class() {
      return [
        h("p", { class: "hint" }, "Your class sets your hit points, saving throws, training and spellcasting."),
        h("div", { class: "wiz-list", role: "radiogroup", "aria-label": "Class" }, ...(built.ref.classes || []).map((c) => h("div", { class: "wiz-item" },
          radio("wiz-class", c.name, W.class === c.name, c.name, () => change("class", c.name),
            ` d${c.hit_die} hit die · saves ${(c.saves || []).map((a) => a.toUpperCase()).join(", ")}` +
            `${c.armor?.length ? ` · ${listText(c.armor)} armor` : ""}${c.spellcasting_ability ? ` · casts with ${c.spellcasting_ability.toUpperCase()}` : ""}`),
          rulesText(refText("classes", c.name))))),
      ];
    },
    origin() {
      const bg = (built.ref.backgrounds || []).find((b) => b.name === W.background);
      const sp = (built.ref.species || []).find((s) => s.name === W.species);
      const out = [
        h("p", { class: "hint" }, "Your background gives ability increases, skills, a tool and an origin feat; your species gives size, speed and traits."),
        select("Background", opts.backgrounds, W.background, (v) => change("background", v)),
        bg ? h("p", { class: "muted wiz-info" }, `Raises ${listText((bg.abilities || []).map((a) => ABILITY_LABEL[a] || a))} · skills ${listText(bg.skills || [])}` +
          `${bg.tools?.length ? ` · ${listText(bg.tools)}` : ""}${bg.feat ? ` · origin feat ${bg.feat}` : ""}`) : null,
        bg ? rulesText(refText("backgrounds", bg.name)) : null,
        select("Species", opts.species, W.species, (v) => change("species", v)),
        sp ? rulesText(refText("species", sp.name)) : null,
      ];
      if (sp) {
        const lineages = opts.lineages(sp.name);
        if (lineages.length) out.push(select("Lineage", lineages, W.lineage, (v) => change("lineage", v)));
        const sizes = opts.sizes(sp.name);
        if (sizes.length > 1) out.push(select("Size", [["small", "Small"], ["medium", "Medium"]], W.size, (v) => change("size", v)));
      }
      if (sp && bg) {
        const l = opts.languages(sp.name, bg.name);
        out.push(h("fieldset", { class: "wiz-group" }, h("legend", {}, "Languages"),
          h("p", { class: "hint" }, `You know ${l.given.join(", ")}. Choose ${l.count} more:`),
          counted(Math.min(l.count, l.standard.length), listOf("languages").length, "language"),
          h("div", { class: "wiz-grid" }, ...l.standard.map((n) => check(n, listOf("languages").includes(n), n, (e) => change("languages", e.target.checked ? [...listOf("languages"), n] : listOf("languages").filter((x) => x !== n)))))));
      }
      return out;
    },
    abilities() {
      const bg = (built.ref.backgrounds || []).find((b) => b.name === W.background);
      const method = W.abilities;
      const methods = { standard_array: "Standard array", point_buy: "Point buy", rolled: "Roll", manual: "Type them in" };
      const spent = ABILITY_KEYS.reduce((n, a) => n + (Create.POINT_COST[W[a]] ?? 0), 0);
      const scoreInput = (a) => {
        if (method === "standard_array") {
          const taken = ABILITY_KEYS.filter((x) => x !== a).map((x) => W[x]);
          return h("select", { "aria-label": ABILITY_LABEL[a], onchange: (e) => { set(a, e.target.value ? Number(e.target.value) : null); render(); } },
            h("option", { value: "" }, "—"), ...Create.STANDARD_ARRAY.map((v) => h("option", { value: String(v), selected: W[a] === v, disabled: taken.includes(v) }, String(v))));
        }
        const [min, max] = method === "point_buy" ? [8, 15] : method === "rolled" ? [3, 18] : [1, 20];
        return h("input", { type: "number", min: String(min), max: String(max), value: W[a] ?? "", "aria-label": ABILITY_LABEL[a],
          onchange: (e) => { set(a, e.target.value === "" ? null : Math.trunc(Number(e.target.value))); render(); } });
      };
      const bonus = (a) => (W.plus_2 === a ? 2 : 0) + (listOf("plus_1").includes(a) ? 1 : 0);
      const out = [
        h("fieldset", { class: "wiz-group" }, h("legend", {}, "How you make your scores"),
          h("div", { class: "wiz-row" }, ...Object.entries(methods).map(([k, label]) => radio("wiz-method", k, method === k, label, () => change("abilities", k))))),
        method === "point_buy" ? h("p", { class: spent > Create.POINTS ? "hint warn-soft" : "hint" }, `${Create.POINTS - spent} of ${Create.POINTS} points left. Scores cost 0 (8) to 9 (15).`) : null,
        method === "standard_array" ? h("p", { class: "hint" }, `Use each of ${Create.STANDARD_ARRAY.join(", ")} once.`) : null,
        method === "rolled" ? h("p", { class: "hint" }, h("button", { type: "button", id: "wiz-roll", onclick: rollScores }, "Roll 4d6 six times"),
          " Each score is the highest three of four d6. Swap them between abilities as you like.") : null,
      ];
      const table = h("table", { class: "wiz-scores" },
        h("thead", {}, h("tr", {}, h("th", {}, "Ability"), h("th", {}, "Base"), h("th", {}, "Background"), h("th", {}, "Score"))),
        h("tbody", {}, ...ABILITY_KEYS.map((a) => {
          const total = W[a] != null ? W[a] + bonus(a) : null;
          return h("tr", {}, h("th", { scope: "row" }, ABILITY_LABEL[a]), h("td", {}, scoreInput(a)), h("td", {}, bonus(a) ? `+${bonus(a)}` : ""),
            h("td", {}, total == null ? "" : `${total} (${signed(mod(total))})`));
        })));
      out.push(table);
      if (bg?.abilities?.length) {
        const ab = bg.abilities;
        const three = !W.plus_2 && listOf("plus_1").length === 3;
        out.push(h("fieldset", { class: "wiz-group" }, h("legend", {}, `${bg.name}: raise ${listText(ab.map((a) => ABILITY_LABEL[a]))}`),
          h("div", { class: "wiz-row" },
            radio("wiz-plus", "two", !three, "+2 to one, +1 to another", () => { set("plus_1", null); render(); }),
            radio("wiz-plus", "three", three, "+1 to all three", () => { set("plus_2", null); set("plus_1", [...ab]); render(); })),
          three ? null : h("div", { class: "wiz-row" },
            select("+2", ab.map((a) => [a, ABILITY_LABEL[a]]), W.plus_2, (v) => { set("plus_2", v); if (listOf("plus_1")[0] === v) set("plus_1", null); render(); }),
            select("+1", ab.filter((a) => a !== W.plus_2).map((a) => [a, ABILITY_LABEL[a]]), listOf("plus_1")[0], (v) => { set("plus_1", v ? [v] : null); render(); }))));
      } else out.push(h("p", { class: "hint" }, "Choose a background (Origin) for its ability increases."));
      return out;
    },
    skills() {
      if (!W.class || !W.background) return [h("p", { class: "hint" }, "Choose a class and a background first.")];
      const s = opts.skills(W.class, W.background);
      const m = opts.masteries(W.class);
      return [
        h("p", { class: "hint" }, `From ${W.background}: ${s.known.join(", ") || "no skills"}.`),
        h("fieldset", { class: "wiz-group" }, h("legend", {}, `${W.class} skills`), counted(s.count, listOf("skills").length, "skill"),
          h("div", { class: "wiz-grid" }, ...s.from.map((n) => check(n, listOf("skills").includes(n), n, (e) => { toggle("skills", n, e.target.checked); render(); })))),
        m.count ? h("fieldset", { class: "wiz-group" }, h("legend", {}, "Weapon Mastery"), counted(m.count, listOf("masteries").length, "weapon"),
          h("div", { class: "wiz-grid" }, ...m.from.map((n) => check(n, listOf("masteries").includes(n), n, (e) => { toggle("masteries", n, e.target.checked); render(); },
            built.ref.items.find((i) => i.name === n)?.mastery)))) : null,
      ];
    },
    equipment() {
      const out = [];
      for (const [owner, name, key] of [["class", W.class, "class_equipment"], ["background", W.background, "background_equipment"]]) {
        if (!name) { out.push(h("p", { class: "hint" }, `Choose a ${owner} first.`)); continue; }
        const options = opts.equipment(owner, name);
        if (!options.length) { out.push(h("p", { class: "hint" }, `The rules data has no starting equipment for ${name}: add your equipment on the sheet.`)); continue; }
        const describe = (o) => [...o.items.map((e) => {
          const n = e.item || e.other || e.note || listText((e.choose || e.choose_category || []).map(String));
          return `${n}${e.quantity > 1 ? ` ×${e.quantity}` : ""}${(e.item || e.other) && e.note ? ` (${e.note})` : ""}`;
        }), o.gp ? `${o.gp} GP` : null].filter(Boolean).join(", ");
        const chosen = options.find((o) => o.option === W[key]);
        out.push(h("fieldset", { class: "wiz-group" }, h("legend", {}, `${name}'s equipment`),
          ...options.map((o) => radio(`wiz-${key}`, o.option, W[key] === o.option, `Option ${o.option}`, () => {
            for (const p of Object.keys(picks)) if (p.startsWith(owner + ":")) delete picks[p];
            syncPicks(); set(key, o.option); render();
          }, ` ${describe(o)}`)),
          ...(chosen ? chosen.items.map((e, i) => (e.choose || e.choose_category ? select(e.note || `Choose ${listText(e.choose_category || [])}`,
            opts.pickFrom(e), picks[`${owner}:${i}`], (v) => { picks[`${owner}:${i}`] = v; syncPicks(); render(); }) : null)) : [])));
      }
      return out;
    },
    spells() {
      const s = opts.spells(W.class);
      const summary = (n) => { const sp = built.ref.spells.find((x) => x.name === n); return sp ? ` ${sp.level ? `level ${sp.level} ` : ""}${lc(sp.school || "")}${sp.summary ? ` — ${sp.summary}` : ""}` : ""; };
      return [
        s.cantrips ? h("fieldset", { class: "wiz-group" }, h("legend", {}, "Cantrips"), counted(s.cantrips, listOf("cantrips").length, "cantrip"),
          h("div", { class: "wiz-list" }, ...s.cantripList.map((n) => check(n, listOf("cantrips").includes(n), n, (e) => { toggle("cantrips", n, e.target.checked); render(); }, summary(n))))) : null,
        s.prepared ? h("fieldset", { class: "wiz-group" }, h("legend", {}, "Prepared spells"), counted(s.prepared, listOf("spells").length, "spell"),
          h("div", { class: "wiz-list" }, ...s.spellList.map((n) => check(n, listOf("spells").includes(n), n, (e) => { toggle("spells", n, e.target.checked); render(); }, summary(n))))) : null,
      ];
    },
    details() {
      const text = (k, label, area = false) => h("label", { class: "wiz-field" }, h("span", {}, label),
        h(area ? "textarea" : "input", { id: `wiz-${k}`, value: W[k] || "", rows: area ? "2" : null, oninput: (e) => set(k, e.target.value.trim()) }));
      return [
        text("name", "Name (required)"), text("player", "Player"),
        select("Alignment", ALIGNMENTS, W.alignment, (v) => { set("alignment", v); render(); }, "—"),
        text("personality", "Personality traits", true), text("ideals", "Ideals", true), text("bonds", "Bonds", true), text("flaws", "Flaws", true),
        text("appearance", "Appearance", true), text("backstory", "Backstory", true),
      ];
    },
    review() {
      const left = problems();
      if (left.length) {
        return [h("p", {}, `${left.length} thing${left.length > 1 ? "s" : ""} to finish:`),
          h("ul", { class: "wiz-problems" }, ...left.map((p) => {
            const at = stepOfProblem(p);
            return h("li", {}, p, " ", at !== "review" ? h("button", { type: "button", class: "small", onclick: () => go(at) }, `Go to ${WIZARD_STEPS.find((s) => s.id === at).title}`) : null);
          }))];
      }
      const c = Create.character(W, built);
      const row = (label, value) => (value ? h("tr", {}, h("th", { scope: "row" }, label), h("td", {}, value)) : null);
      return [
        h("table", { class: "wiz-summary" }, h("tbody", {},
          row("Character", `${c.name}: ${c.species}${c.lineage ? ` (${c.lineage})` : ""} ${c.classes[0].class} 1, ${c.background}`),
          row("Hit points", String(c.max_hp)),
          row("Scores", ABILITY_KEYS.map((a) => `${a.toUpperCase()} ${c[a]}`).join(" · ")),
          row("Saving throws", c.saves.map((a) => a.toUpperCase()).join(", ")),
          row("Skills", c.skills.map((s) => s.skill).join(", ")),
          ...[["armor", "Armor training"], ["weapon", "Weapons"], ["tool", "Tools"], ["mastery", "Weapon Mastery"], ["language", "Languages"]]
            .map(([kind, label]) => row(label, c.proficiencies.filter((p) => p.kind === kind).map((p) => p.name).join(", "))),
          row("Equipment", [...c.items.map((i) => `${i.name}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`), c.gp ? `${c.gp} GP` : null].filter(Boolean).join(", ")),
          row("Spells", c.spells.map((s) => s.name).join(", ")),
          row("Origin feat", c.features.map((f) => f.name).join(", ")))),
        h("p", { class: "hint" }, "Everything stays editable on the sheet. Armor and weapons start equipped; HP is at its maximum."),
      ];
    },
  };

  function rollScores() {
    const d6 = () => { const b = new Uint32Array(1); crypto.getRandomValues(b); return (b[0] % 6) + 1; };
    const rolls = ABILITY_KEYS.map(() => { const r = [d6(), d6(), d6(), d6()].sort((x, y) => y - x); return { r, total: r[0] + r[1] + r[2] }; });
    ABILITY_KEYS.forEach((a, i) => set(a, rolls[i].total));
    toast(`Rolled ${rolls.map((x) => `${x.total} [${x.r.join(" ")}]`).join(", ")}.`, 8000);
    render();
  }

  // ---------------------------------------------------------------- frame
  function go(id) { step = id; render(); $("#wiz-heading")?.focus(); }
  function finish(saveIt) {
    let character;
    try { character = Create.character(W, built, { now: localNow() }); } catch (err) {
      if (err instanceof Create.ChoiceError) { go("review"); return; }
      throw err;
    }
    startSheet({ character, rules, history: History.toFile(SheetFile.created(character)) });
    markDirty();
    if (saveIt) save();
    else toast(`${character.name} is ready. Save (Ctrl+S) to keep the sheet.`, 6000);
  }
  function render() {
    const list = steps();
    if (!list.some((s) => s.id === step)) step = "review";
    const i = list.findIndex((s) => s.id === step);
    const left = problems();
    const todo = (id) => left.some((p) => stepOfProblem(p) === id);
    const body = render_[step]();
    start.replaceChildren(h("section", { class: "card wizard", id: "wizard", "aria-labelledby": "wiz-heading" },
      h("ol", { class: "wiz-steps" }, ...list.map((s, j) => h("li", {}, h("button", {
        type: "button", class: s.id === step ? "current" : todo(s.id) && j < i ? "todo" : null, "aria-current": s.id === step ? "step" : null,
        onclick: () => go(s.id),
      }, `${j + 1}. ${s.title}`)))),
      h("h2", { id: "wiz-heading", tabindex: "-1" }, list[i].title),
      h("div", { class: "wiz-body" }, ...[body].flat()),
      h("div", { class: "wiz-nav" },
        h("button", { type: "button", id: "wiz-back", disabled: i === 0, onclick: () => go(list[i - 1].id) }, "Back"),
        step === "review"
          ? [h("button", { type: "button", class: "primary", id: "wiz-create", disabled: left.length > 0, onclick: () => finish(false) }, "Create"),
            h("button", { type: "button", id: "wiz-create-save", disabled: left.length > 0, onclick: () => finish(true) }, "Create and save…")]
          : h("button", { type: "button", class: "primary", id: "wiz-next", onclick: () => go(list[i + 1].id) }, "Next"),
        h("span", { class: "wiz-spacer" }),
        h("button", { type: "button", class: "link", id: "wiz-blank", "data-help": "Make a blank sheet and fill it in yourself.",
          onclick: () => startSheet({ character: newCharacter(W.name || ""), rules }) }, "Skip to a blank sheet"),
        h("button", { type: "button", class: "link", id: "wiz-cancel", onclick: () => start.replaceChildren(...cards) }, "Cancel"))),
      footer ?? "");
  }
  render();
  $("#wiz-heading").focus();
};
})();
