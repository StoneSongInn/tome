"use strict";

/* Tome's character creation wizard, on the start screen: step by step from
 * rules data to a finished character of level 1 to 20. Every rule and check is
 * create.js's; this file only asks and shows. Nothing is made until Create:
 * until then the choices live in this page.
 *
 * Uses sheet.js's helpers (h, toast, startSheet, save, localNow). Only
 * openWizard is global: the page's scripts share one scope.
 */

const openWizard = (() => {
const WIZARD_STEPS = [
  { id: "class", title: "Class", keys: ["class", "level", "subclass", "class_2", "level_2", "subclass_2", "class_3", "level_3", "subclass_3"] },
  { id: "origin", title: "Origin", keys: ["background", "species", "lineage", "size", "languages", "species_skills", "species_feat", "feat_proficiencies", "species_feat_proficiencies"] },
  { id: "abilities", title: "Ability scores", keys: ["abilities", "str", "dex", "con", "int", "wis", "cha", "plus_2", "plus_1"] },
  { id: "levels", title: "Feats and hit points", keys: ["feats", "improvements", "hp_method", "hp_rolls"] },
  { id: "skills", title: "Skills", keys: ["skills", "skills_2", "skills_3", "masteries"] },
  { id: "equipment", title: "Equipment", keys: ["class_equipment", "background_equipment", "equipment_picks"] },
  { id: "spells", title: "Spells", keys: ["cantrips", "spells", "cantrips_2", "spells_2", "cantrips_3", "spells_3", "feat_list", "feat_ability", "feat_cantrips", "feat_spells",
    "species_feat_list", "species_feat_ability", "species_feat_cantrips", "species_feat_spells"] },
  { id: "details", title: "Details", keys: ["name", "player", "alignment", "personality", "ideals", "bonds", "flaws", "appearance", "backstory"] },
  { id: "review", title: "Review", keys: [] },
];
const ABILITY_KEYS = ["str", "dex", "con", "int", "wis", "cha"];
const ABILITY_LABEL = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
// The keys of each class: the first, then the second and third (multiclassing).
const SLOT = ["", "_2", "_3"].map((s) => ({ class: `class${s}`, level: `level${s}`, subclass: `subclass${s}`, skills: `skills${s}`, cantrips: `cantrips${s}`, spells: `spells${s}` }));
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
  const featPicks = []; // the feat for each feat a level grants, in order
  const raises = []; // for each of those, the abilities its increases go to
  let step = "class";

  const set = (k, v) => { if (v === "" || v == null || (Array.isArray(v) && !v.length)) delete W[k]; else W[k] = v; };
  const listOf = (k) => W[k] || [];
  const toggle = (k, v, on) => set(k, on ? [...listOf(k), v] : listOf(k).filter((x) => x !== v));
  const syncFeats = () => {
    set("feats", featPicks.filter(Boolean));
    set("improvements", featPicks.flatMap((f, i) => (f ? (raises[i] || []).filter(Boolean) : [])));
  };
  const clearFeats = () => { featPicks.length = 0; raises.length = 0; syncFeats(); };
  // The classes chosen so far: [{class, level, slot}].
  const classList = () => SLOT.filter((s) => W[s.class]).map((s) => ({ class: W[s.class], level: W[s.level] || 1, slot: s }));
  const totalLevel = () => classList().reduce((n, x) => n + x.level, 0);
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
    const slot = SLOT.find((s) => s.class === k || s.level === k);
    if (slot && before[k] !== W[k]) {
      // A class or its level: its subclass, skills, spells, and every class's feats and hit dice.
      const levelsBefore = (before.feats || before.improvements || before.hp_rolls) !== undefined;
      if (k === slot.class) clear(slot.level, slot.subclass);
      else if (W[slot.subclass] && (W[slot.level] || 1) < opts.subclassLevel(W[slot.class])) clear(slot.subclass);
      clear(slot.skills, slot.cantrips, slot.spells, "masteries", "hp_rolls");
      if (levelsBefore && (before.feats || before.improvements)) { clearFeats(); cleared.push("feats"); }
      if (k === "class") { clear("class_equipment"); clearPicks("class"); }
      if (k === slot.class && !W[k]) { // removing a class removes the ones after it
        for (const s of SLOT.slice(SLOT.indexOf(slot) + 1)) clear(s.class, s.level, s.subclass, s.skills, s.cantrips, s.spells);
      }
    }
    if (k === "background" && before.background !== W.background) {
      clear("plus_2", "plus_1", "background_equipment", "feat_list", "feat_ability", "feat_cantrips", "feat_spells", "feat_proficiencies"); clearPicks("background");
      const known = opts.skills(W.class, W.background).known.map(lc);
      if (listOf("skills").some((s) => known.includes(lc(s)))) { set("skills", listOf("skills").filter((s) => !known.includes(lc(s)))); cleared.push("skills"); }
    }
    if (k === "species" && before.species !== W.species) {
      clear("lineage", "size", "languages", "species_skills", "species_feat", "species_feat_proficiencies", "species_feat_list", "species_feat_ability", "species_feat_cantrips", "species_feat_spells");
    }
    if (k === "species_feat" && before.species_feat !== W.species_feat) clear("species_feat_proficiencies", "species_feat_list", "species_feat_ability", "species_feat_cantrips", "species_feat_spells");
    if (k === "abilities" && before.abilities !== W.abilities) clear(...ABILITY_KEYS);
    if (cleared.length) {
      const names = [...new Set(cleared.map((c) => (ABILITY_KEYS.includes(c) ? "ability scores" : c.replace(/_(\d)$/, " $1").replace(/_/g, " "))))];
      toast(`Changed ${k.replace(/_(\d)$/, " $1").replace(/_/g, " ")}: cleared ${names.join(", ")}. Choose again.`, 6000);
    }
    render();
  }

  const castsAs = (x) => { const s = opts.spells(x.class, x.level); return s.cantrips > 0 || s.prepared > 0; };
  const featSpells = () => (W.background ? opts.featSpells(W.background) : null);
  const speciesFeatSpells = () => (W.species_feat ? opts.featSpellsOf(W.species_feat) : null);
  const casts = () => classList().some(castsAs) || !!featSpells() || !!speciesFeatSpells();
  // Feats and hit points: only above level 1, or when level 1 grants a feat (a Fighter's Fighting Style).
  const levels = () => totalLevel() > 1 || opts.featGrants(classList()).length > 0;
  const steps = () => WIZARD_STEPS.filter((s) => (s.id !== "spells" || casts()) && (s.id !== "levels" || levels()));
  const problems = () => Create.problems(W, built);

  // ---------------------------------------------------------------- pieces
  const radio = (group, value, checked, label, onchange, extra = null) => h("label", { class: "wiz-choice" },
    h("input", { type: "radio", name: group, value, checked, onchange }), h("span", {}, h("b", {}, label), extra ? h("span", { class: "muted" }, extra) : null));
  const check = (value, checked, label, onchange, extra = null, disabled = false) => h("label", { class: "wiz-choice" },
    h("input", { type: "checkbox", value, checked, disabled, onchange }), h("span", {}, h("b", {}, label), extra ? h("span", { class: "muted" }, extra) : null));
  const select = (label, values, current, onchange, blank = "Choose…") => h("label", { class: "wiz-field" }, h("span", {}, label),
    h("select", { onchange: (e) => onchange(e.target.value) }, blank === null ? null : h("option", { value: "" }, blank),
      ...values.map((v) => { const [value, text] = Array.isArray(v) ? v : [v, v]; return h("option", { value, selected: value === current }, text); })));
  const rulesText = (text) => (text ? h("details", { class: "wiz-text" }, h("summary", {}, "Rules text"), h("div", {}, text)) : null);
  const counted = (n, chosen, what) => h("p", { class: chosen === n ? "hint" : "hint warn-soft" }, `Choose ${n} ${what}${n === 1 ? "" : "s"}: ${chosen} chosen.`);
  const listText = (xs) => xs.map((x) => capitalize(String(x))).join(", ");
  const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ---------------------------------------------------------------- steps
  const render_ = {
    class() {
      const classes = built.ref.classes || [];
      const used = classList().map((x) => x.class);
      // Level and subclass for the class in a slot.
      const levelPicker = (s) => {
        const others = totalLevel() - (W[s.level] || 1);
        const at = opts.subclassLevel(W[s.class]), subs = opts.subclasses(W[s.class]);
        return h("div", { class: "wiz-row" },
          select(`${W[s.class]} level`, Array.from({ length: Math.max(1, 20 - others) }, (_, i) => String(i + 1)), String(W[s.level] || 1),
            (v) => change(s.level, Number(v) > 1 ? Number(v) : null), null),
          (W[s.level] || 1) >= at && subs.length ? select(built.ref.classes.find((c) => c.name === W[s.class])?.subclass_title || "Subclass", subs, W[s.subclass],
            (v) => { set(s.subclass, v); render(); }) : null);
      };
      const out = [
        h("p", { class: "hint" }, "Your class sets your hit points, saving throws, training and spellcasting."),
        h("div", { class: "wiz-list", role: "radiogroup", "aria-label": "Class" }, ...classes.map((c) => h("div", { class: "wiz-item" },
          radio("wiz-class", c.name, W.class === c.name, c.name, () => change("class", c.name),
            ` d${c.hit_die} hit die · saves ${(c.saves || []).map((a) => a.toUpperCase()).join(", ")}` +
            `${c.armor?.length ? ` · ${listText(c.armor)} armor` : ""}${c.spellcasting_ability ? ` · casts with ${c.spellcasting_ability.toUpperCase()}` : ""}`),
          rulesText(refText("classes", c.name))))),
      ];
      if (!W.class) return out;
      out.push(h("fieldset", { class: "wiz-group" }, h("legend", {}, "Level"), levelPicker(SLOT[0])));
      // Multiclassing: a second class, then a third.
      const mc = h("fieldset", { class: "wiz-group" }, h("legend", {}, "Multiclassing (optional)"),
        h("p", { class: "hint" }, "Another class needs 13 or more in its primary ability, and in your first class's. Its levels add to your character level."));
      for (const s of SLOT.slice(1)) {
        const prev = SLOT[SLOT.indexOf(s) - 1];
        if (!W[prev.class]) break;
        const free = classes.filter((c) => c.name === W[s.class] || !used.includes(c.name));
        const need = (c) => (c.primary_abilities?.length ? ` (${c.primary_abilities.map((a) => a.toUpperCase()).join(c.primary_either ? " or " : " and ")} 13)` : "");
        mc.append(select(s === SLOT[1] ? "Second class" : "Third class", free.map((c) => [c.name, c.name + need(c)]), W[s.class],
          (v) => change(s.class, v || null), "None"));
        if (W[s.class]) mc.append(levelPicker(s));
        if (totalLevel() >= 20) break;
      }
      if (totalLevel() < 20 || W.class_2) out.push(mc);
      out.push(h("p", { class: "hint" }, `Character level ${totalLevel()}.`));
      return out;
    },
    levels() {
      const grants = opts.featGrants(classList());
      const NAME = { origin: "Origin", general: "General", fighting_style: "Fighting Style", epic_boon: "Epic Boon" };
      const out = [];
      if (grants.length) {
        const box = h("fieldset", { class: "wiz-group" }, h("legend", {}, "Feats"),
          h("p", { class: "hint" }, "Ability Score Improvement raises one score by 2 or two by 1. A score can't go over 20 (30 with an Epic Boon)."));
        grants.forEach((g, i) => {
          const list = opts.feats(g.category);
          box.append(select(`${g.class} level ${g.level}: ${NAME[g.category] || g.category} feat`, list, featPicks[i],
            (v) => { featPicks[i] = v || null; raises[i] = []; syncFeats(); render(); }));
          const inc = featPicks[i] ? opts.increases(featPicks[i]) : { count: 0 };
          if (inc.count) {
            box.append(h("div", { class: "wiz-row wiz-raises" }, ...Array.from({ length: inc.count }, (_, j) =>
              select(`+1`, inc.from.map((a) => [a, ABILITY_LABEL[a]]), raises[i]?.[j], (v) => { (raises[i] ||= [])[j] = v || null; syncFeats(); render(); }))));
          }
          if (featPicks[i]) box.append(rulesText(refText("feats", featPicks[i])));
        });
        out.push(box);
      }
      if (totalLevel() > 1) {
        const dice = classList().flatMap((x, i) => Array.from({ length: x.level - (i === 0 ? 1 : 0) }, () => opts.hitDie(x.class)));
        const rolled = W.hp_method === "rolled";
        const box = h("fieldset", { class: "wiz-group" }, h("legend", {}, "Hit points"),
          h("p", { class: "hint" }, `Level 1 gives your first class's whole hit die. Each later level gives ${dice.length > 1 ? "a die" : "the die"} of its class (${dice.map((d) => `d${d}`).join(", ")}): the fixed value (half the die + 1) or a roll. Your Constitution modifier is added every level.`),
          h("div", { class: "wiz-row" },
            radio("wiz-hp", "fixed", !rolled, "Fixed", () => { set("hp_method", null); set("hp_rolls", null); render(); }),
            radio("wiz-hp", "rolled", rolled, "Roll", () => { set("hp_method", "rolled"); render(); })));
        if (rolled) {
          const rolls = listOf("hp_rolls");
          box.append(h("p", { class: "hint" }, h("button", { type: "button", id: "wiz-roll-hp", onclick: () => {
            set("hp_rolls", dice.map((d) => { const b = new Uint32Array(1); crypto.getRandomValues(b); return (b[0] % d) + 1; }));
            toast(`Rolled ${listOf("hp_rolls").join(", ")}.`, 6000); render();
          } }, "Roll them"), " or type them in."),
          h("div", { class: "wiz-grid" }, ...dice.map((d, i) => h("label", { class: "wiz-field" }, h("span", {}, `Level ${i + 2} (d${d})`),
            h("input", { type: "number", min: "1", max: String(d), value: rolls[i] ?? "", onchange: (e) => {
              const next = dice.map((_, j) => (j === i ? Math.trunc(Number(e.target.value)) || null : rolls[j] ?? null));
              set("hp_rolls", next.every((x) => x) ? next : next.filter((x) => x)); render();
            } })))));
        }
        out.push(box);
      }
      return out;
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
      // Skills or tools of your choice from a feat (Skilled): what the
      // character doesn't have yet, beyond the other feat's picks.
      const cls1 = (built.ref.classes || []).find((x) => x.name === W.class);
      const knownProfs = (key) => [...(bg?.skills || []), ...listOf("skills"), ...listOf("species_skills"), ...(bg?.tools || []), ...(cls1?.tools || []),
        ...(key === "species_feat_proficiencies" ? listOf("feat_proficiencies") : [])];
      const profPicks = (key, feat) => {
        const pc = feat ? opts.proficiencyChoice(feat, knownProfs(key)) : null;
        if (!pc) return null;
        const from = [...new Set([...listOf(key), ...pc.from])];
        const n = Math.min(pc.count, from.length), got = listOf(key).length;
        return [h("p", { class: got === n ? "hint" : "hint warn-soft" }, `Choose ${n} skill${n === 1 ? "" : "s"} or tool${n === 1 ? "" : "s"} for ${pc.feat}: ${got} chosen.`),
          h("div", { class: "wiz-grid wiz-prof-picks" }, ...from.map((n) => check(n, listOf(key).includes(n), n, (e) => { toggle(key, n, e.target.checked); render(); })))];
      };
      const bgPicks = profPicks("feat_proficiencies", bg?.feat);
      if (bgPicks) out.push(h("fieldset", { class: "wiz-group", id: "wiz-feat-proficiencies" }, h("legend", {}, `${bg.feat} (your origin feat)`), bgPicks));
      // The species' skill and feat of your choice (the Human's Skillful and Versatile).
      const t = sp ? opts.speciesTraits(sp.name) : null;
      if (t?.skills || t?.featCategory) {
        const known = [...(bg?.skills || []), ...listOf("skills")].map(lc);
        const from = (built.ref.skills || []).map((s) => s.name).filter((n) => !known.includes(lc(n)));
        const NAME = { origin: "Origin", general: "General", fighting_style: "Fighting Style", epic_boon: "Epic Boon" };
        out.push(h("fieldset", { class: "wiz-group", id: "wiz-species-traits" }, h("legend", {}, `From ${sp.name}`),
          t.skills ? [counted(Math.min(t.skills, from.length), listOf("species_skills").length, "skill"),
            h("div", { class: "wiz-grid" }, ...from.map((n) => check(n, listOf("species_skills").includes(n), n, (e) => { toggle("species_skills", n, e.target.checked); render(); })))] : null,
          t.featCategory ? select(`${NAME[t.featCategory] || t.featCategory} feat`, t.feats, W.species_feat, (v) => change("species_feat", v)) : null,
          W.species_feat ? rulesText(refText("feats", W.species_feat)) : null,
          profPicks("species_feat_proficiencies", W.species_feat),
          W.species_feat && speciesFeatSpells() ? h("p", { class: "hint" }, `Choose ${W.species_feat}'s spells on the Spells step.`) : null));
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
      const m = opts.masteries(classList());
      const extra = [];
      let known = [...s.known, ...listOf("skills")];
      for (const x of classList().slice(1)) {
        const ms = opts.multiclassSkills(x.class, known);
        if (!ms.count) continue;
        const k = x.slot.skills;
        extra.push(h("fieldset", { class: "wiz-group" }, h("legend", {}, `${x.class} skill (multiclassing)`), counted(ms.count, listOf(k).length, "skill"),
          h("div", { class: "wiz-grid" }, ...ms.from.map((n) => check(n, listOf(k).includes(n), n, (e) => { toggle(k, n, e.target.checked); render(); })))));
        known = [...known, ...listOf(k)];
      }
      return [
        h("p", { class: "hint" }, `From ${W.background}: ${s.known.join(", ") || "no skills"}.`),
        h("fieldset", { class: "wiz-group" }, h("legend", {}, `${W.class} skills`), counted(s.count, listOf("skills").length, "skill"),
          h("div", { class: "wiz-grid" }, ...s.from.map((n) => check(n, listOf("skills").includes(n), n, (e) => { toggle("skills", n, e.target.checked); render(); })))),
        ...extra,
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
      const summary = (n) => { const sp = built.ref.spells.find((x) => x.name === n); return sp ? ` ${sp.level ? `level ${sp.level} ` : ""}${lc(sp.school || "")}${sp.summary ? ` — ${sp.summary}` : ""}` : ""; };
      const several = classList().filter(castsAs).length > 1 || !!featSpells() || !!speciesFeatSpells();
      return [...classList().filter(castsAs).flatMap((x) => {
        const s = opts.spells(x.class, x.level), { cantrips: ck, spells: sk } = x.slot;
        const of = several ? `${x.class} ` : "";
        return [
          s.cantrips ? h("fieldset", { class: "wiz-group" }, h("legend", {}, `${of}Cantrips`), counted(s.cantrips, listOf(ck).length, "cantrip"),
            h("div", { class: "wiz-list" }, ...s.cantripList.map((n) => check(n, listOf(ck).includes(n), n, (e) => { toggle(ck, n, e.target.checked); render(); }, summary(n))))) : null,
          s.prepared ? h("fieldset", { class: "wiz-group" }, h("legend", {}, `${of}Prepared spells${s.maxSpell > 1 ? ` (level 1 to ${s.maxSpell})` : ""}`), counted(s.prepared, listOf(sk).length, "spell"),
            h("div", { class: "wiz-list" }, ...s.spellList.map((n) => check(n, listOf(sk).includes(n), n, (e) => { toggle(sk, n, e.target.checked); render(); }, summary(n))))) : null,
        ];
      }), ...featSection(summary, featSpells(), "feat", "wiz-feat-spells", "your origin feat"),
      ...featSection(summary, speciesFeatSpells(), "species_feat", "wiz-species-feat-spells", `from ${W.species}`)];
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
          row("Character", `${c.name}: ${c.species}${c.lineage ? ` (${c.lineage})` : ""} ${c.classes.map((x) => `${x.class}${x.subclass ? ` (${x.subclass})` : ""} ${x.level}`).join(" / ")}, ${c.background}`),
          row("Hit points", String(c.max_hp)),
          row("Scores", ABILITY_KEYS.map((a) => `${a.toUpperCase()} ${c[a]}`).join(" · ")),
          row("Saving throws", c.saves.map((a) => a.toUpperCase()).join(", ")),
          row("Skills", c.skills.map((s) => s.skill).join(", ")),
          ...[["armor", "Armor training"], ["weapon", "Weapons"], ["tool", "Tools"], ["mastery", "Weapon Mastery"], ["language", "Languages"]]
            .map(([kind, label]) => row(label, c.proficiencies.filter((p) => p.kind === kind).map((p) => p.name).join(", "))),
          row("Equipment", [...c.items.map((i) => `${i.name}${i.quantity > 1 ? ` ×${i.quantity}` : ""}`), c.gp ? `${c.gp} GP` : null].filter(Boolean).join(", ")),
          row("Spells", c.spells.map((s) => s.name).join(", ")),
          row("Origin feat", c.features.filter((f) => f.source === "background" || f.source === "species").map((f) => f.name).join(", ")),
          row("Feats", c.features.filter((f) => f.source === "feat").map((f) => f.name).join(", ")))),
        h("p", { class: "hint" }, "Everything stays editable on the sheet. Armor and weapons start equipped; HP is at its maximum."),
      ];
    },
  };

  // A feat's spells (Magic Initiate): list, ability, cantrips and spells,
  // under the keys prefix_list, prefix_ability, prefix_cantrips, prefix_spells.
  function featSection(summary, f, prefix, id, whose) {
    if (!f) return [];
    const k = (s) => `${prefix}_${s}`;
    const list = f.list || W[k("list")];
    const box = h("fieldset", { class: "wiz-group", id }, h("legend", {}, `${f.name} (${whose})`),
      h("p", { class: "hint" }, `${f.feat} gives ${[f.cantrips ? `${f.cantrips} cantrip${f.cantrips > 1 ? "s" : ""}` : "", f.spells ? `${f.spells} level ${f.level} spell${f.spells > 1 ? "s" : ""}${f.alwaysPrepared ? ", always prepared" : ""}` : ""].filter(Boolean).join(" and ")}, cast with the ability you choose.`),
      h("div", { class: "wiz-row" },
        f.list ? null : select("Spell list", f.lists, W[k("list")], (v) => { set(k("list"), v); set(k("cantrips"), null); set(k("spells"), null); render(); }),
        f.abilities.length > 1 ? select("Spellcasting ability", f.abilities.map((a) => [a, `${ABILITY_LABEL[a]} (${(W[a] ?? 0) + (W.plus_2 === a ? 2 : 0) + (listOf("plus_1").includes(a) ? 1 : 0)})`]), W[k("ability")],
          (v) => { set(k("ability"), v); render(); }) : null));
    if (list) {
      const group = (k, n, from, what) => (n ? [counted(Math.min(n, from.length), listOf(k).length, what),
        h("div", { class: "wiz-list" }, ...from.map((x) => check(x, listOf(k).includes(x), x, (e) => { toggle(k, x, e.target.checked); render(); }, summary(x))))] : []);
      box.append(...group(k("cantrips"), f.cantrips, f.cantripList(list), `${list} cantrip`), ...group(k("spells"), f.spells, f.spellList(list), `level ${f.level} ${list} spell`));
    }
    return [box];
  }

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
