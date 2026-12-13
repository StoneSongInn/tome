"use strict";

/* Tome character creation: a player's choices plus rules data make a
 * character, as a sheet holds it.
 *
 * Choices are flat JSON (docs/wiki/Character-creation.md):
 *
 *   {"name": "Warden of the Road", "class": "Fighter", "background": "Soldier",
 *    "species": "Human", "abilities": "standard_array",
 *    "str": 15, "dex": 13, "con": 14, "int": 8, "wis": 12, "cha": 10,
 *    "plus_2": "str", "plus_1": ["con"], "skills": ["Athletics", "Perception"], ...}
 *
 *   Create.problems(choices, built)   every problem with the choices: []
 *                                     when they make a character
 *   Create.character(choices, built)  the character (throws ChoiceError
 *                                     listing the problems otherwise)
 *   Create.options(built)             what can be chosen, for menus
 *   Create.example(className, built)  choices that pass, to start from
 *
 * built is what Rules.build returns. The rules are the SRD 5.2.1's for a
 * level 1 character. No DOM: the wizard on the start screen and
 * scripts/make-sheet.js both use it.
 */

const Create = (() => {
  const R = typeof Rules !== "undefined" ? Rules : require("./rules.js");
  const { suggest, ITEM_CATEGORIES, ABILITIES } = R.spec;
  const norm = R.norm;
  const quote = (s) => JSON.stringify(String(s));
  const same = (a, b) => norm(a) === norm(b);
  const isObject = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  const meant = (word, options) => {
    const s = suggest(String(word), options);
    return s.length ? ` (did you mean ${s.map(quote).join(" or ")}?)` : "";
  };
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const mod = (score) => Math.floor((score - 10) / 2);

  const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
  const POINT_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  const POINTS = 27;
  const METHODS = ["standard_array", "point_buy", "rolled", "manual"];
  const TEXT = ["player", "alignment", "deity", "personality", "ideals", "bonds", "flaws", "appearance", "backstory", "notes"];

  // Every key a choices file can have, with its type.
  const FIELDS = {
    name: "string", class: "string", background: "string", species: "string", lineage: "string", size: "string",
    abilities: "string", str: "int", dex: "int", con: "int", int: "int", wis: "int", cha: "int",
    plus_2: "string", plus_1: "strings", skills: "strings", masteries: "strings", languages: "strings",
    class_equipment: "string", background_equipment: "string", equipment_picks: "strings",
    cantrips: "strings", spells: "strings",
    ...Object.fromEntries(TEXT.map((k) => [k, "string"])),
  };

  class ChoiceError extends Error {
    constructor(problems) {
      super(problems.join("\n"));
      this.name = "ChoiceError";
      this.problems = problems;
    }
  }

  // ---------------------------------------------------------------- lookups
  function index(built) {
    const ref = built?.ref || {};
    const find = (list, name) => (list || []).find((x) => same(x.name, name));
    const typeOf = Object.fromEntries(Object.entries(ITEM_CATEGORIES).map(([k, [code]]) => [k, code]));
    return {
      ref,
      refs: built?.offline?.refs || {},
      cls: (n) => find(ref.classes, n),
      background: (n) => find(ref.backgrounds, n),
      species: (n) => find(ref.species, n),
      item: (n) => find(ref.items, n),
      skill: (n) => find(ref.skills, n),
      spell: (n) => find(ref.spells, n),
      language: (n) => find(ref.languages, n),
      typeOf,
      equipment: (owner, name) => (ref.starting_equipment || []).filter((o) => o[owner] !== undefined && same(o[owner], name)),
    };
  }

  // What a class lets a level 1 character have.
  function level1(cls) {
    const slots = cls?.spell_slots?.[0] || [];
    let maxSpell = 0;
    slots.forEach((n, i) => { if (n > 0) maxSpell = i + 1; });
    // Pact slots aren't in the data: their level is half the class level, rounded up (as the sheet works it out).
    if (cls?.caster_progression === "pact") maxSpell = 1;
    let masteries = 0;
    for (const [lvl, n] of Object.entries(cls?.weapon_masteries || {})) if (Number(lvl) <= 1) masteries = Math.max(masteries, n);
    return { cantrips: cls?.cantrips?.[0] || 0, prepared: cls?.prepared_spells?.[0] || 0, maxSpell, masteries };
  }

  // Weapons a class is trained with: "simple", "martial" or weapon names.
  const trainedWeapon = (cls, item) => (cls?.weapons || []).some((w) => same(w, item.weapon_category || "") || same(w, item.name));
  const isWeapon = (item) => item?.type === "M" || item?.type === "R";
  const ARMOR_TYPE = { LA: "light", MA: "medium", HA: "heavy", S: "shield" };
  const trainedArmor = (cls, item) => (cls?.armor || []).some((a) => same(a, ARMOR_TYPE[item.type] || "-"));

  // The language names every character picks from, and those given.
  function languageChoices(ix, sp, bg) {
    const given = ["Common", ...(sp?.languages || []), ...(bg?.languages || [])];
    const standard = (ix.ref.languages || []).filter((l) => l.type === "standard" && !given.some((g) => same(g, l.name))).map((l) => l.name);
    return { given: [...new Set(given)], standard, count: 2 };
  }

  // A class's skill options: its list, or every skill.
  const skillOptions = (ix, cls) => (cls?.skill_choices?.choose?.from || (ix.ref.skills || []).map((s) => s.name)).map((n) => ix.skill(n)?.name || n);

  // ---------------------------------------------------------------- options
  function options(built) {
    const ix = index(built);
    const ref = ix.ref;
    return {
      classes: (ref.classes || []).map((c) => c.name),
      backgrounds: (ref.backgrounds || []).map((b) => b.name),
      species: (ref.species || []).map((s) => s.name),
      methods: METHODS, standardArray: STANDARD_ARRAY, pointCost: POINT_COST, points: POINTS,
      lineages: (species) => ix.species(species)?.variants || [],
      sizes: (species) => (ix.species(species)?.size || "S/M").split("/"),
      languages: (species, background) => languageChoices(ix, ix.species(species), ix.background(background)),
      // The class's picks, leaving out skills the background gives. If too
      // few are left to pick from, any other skill will do.
      skills: (cls, background) => {
        const c = ix.cls(cls), bg = ix.background(background);
        const known = (bg?.skills || []).map((n) => ix.skill(n)?.name || n);
        const count = c?.skill_choices?.choose?.count || 0;
        const fresh = (list) => list.filter((x) => !known.some((k) => same(k, x)));
        let from = fresh(skillOptions(ix, c));
        if (from.length < count) from = [...new Set([...from, ...fresh((ix.ref.skills || []).map((s) => s.name))])];
        return { count: Math.min(count, from.length), from, known };
      },
      equipment: (owner, name) => ix.equipment(owner, name),
      // The items a pick in an option can be.
      pickFrom: (entry) => (entry.choose ? entry.choose.map((n) => ix.item(n)?.name || n)
        : (ref.items || []).filter((i) => entry.choose_category.some((c) => ix.typeOf[c] === i.type)).map((i) => i.name)),
      spells: (cls) => {
        const c = ix.cls(cls), l1 = level1(c);
        const list = (lvl) => (ref.spells || []).filter((s) => s.classes.some((x) => same(x, c?.name)) && lvl(s.level)).map((s) => s.name);
        const cantripList = list((l) => l === 0), spellList = l1.maxSpell ? list((l) => l >= 1 && l <= l1.maxSpell) : [];
        // As many as the class gets, or every one the rules data has if fewer.
        return { cantrips: Math.min(l1.cantrips, cantripList.length), prepared: Math.min(l1.prepared, spellList.length), cantripList, spellList };
      },
      masteries: (cls) => {
        const c = ix.cls(cls);
        const from = (ref.items || []).filter((i) => isWeapon(i) && i.mastery && trainedWeapon(c, i)).map((i) => i.name);
        return { count: Math.min(level1(c).masteries, from.length), from };
      },
    };
  }

  // ---------------------------------------------------------------- checks
  // check returns the problems with the choices; when there are none it
  // also returns the character.
  function check(choices, built, { id, now } = {}) {
    const problems = [];
    const bad = (msg) => problems.push(msg);
    if (!isObject(choices)) return { problems: ["the choices aren't a JSON object"] };
    const ix = index(built);
    if (!ix.ref.classes?.length) return { problems: ["the rules data has no classes: choose rules data files first"] };

    // Keys and types.
    const c = {};
    for (const [k, v] of Object.entries(choices)) {
      const type = FIELDS[k];
      if (!type) { bad(`unknown choice ${k}${meant(k, Object.keys(FIELDS).filter((f) => !(f in choices)))}`); continue; }
      if (v === null || v === "" || (Array.isArray(v) && !v.length)) continue;
      if (type === "string" && typeof v !== "string") bad(`${k}: want text, not ${JSON.stringify(v)}`);
      else if (type === "int" && !Number.isInteger(v)) bad(`${k}: want a whole number, not ${JSON.stringify(v)}`);
      else if (type === "strings" && !(Array.isArray(v) && v.every((x) => typeof x === "string"))) bad(`${k}: want a list of names, like ["a", "b"]`);
      else c[k] = typeof v === "string" ? v.trim() : v;
    }
    const pick = (k, list, what) => { // a name from a list, as the list writes it
      if (c[k] === undefined) { bad(`${k}: choose ${what}${list.length ? ` (${list.slice(0, 12).join(", ")}${list.length > 12 ? ", …" : ""})` : ""}`); return null; }
      const found = list.find((x) => same(x, c[k]));
      if (!found) bad(`${k}: ${quote(c[k])} isn't ${what} in the rules data${meant(c[k], list)}`);
      return found ?? null;
    };
    // A list of names from a list, each once, exactly n of them (or all of
    // them, if the rules data has fewer).
    const picks = (k, from, n, what) => {
      if (n !== null) n = Math.min(n, from.length);
      const got = c[k] || [];
      const out = [];
      for (const x of got) {
        const found = from.find((f) => same(f, x));
        if (!found) bad(`${k}: ${quote(x)} isn't ${what}${meant(x, from)}`);
        else if (out.some((o) => same(o, found))) bad(`${k}: ${quote(found)} is listed twice`);
        else out.push(found);
      }
      if (n !== null && got.length !== n) bad(`${k}: choose ${n} ${what}${n === 1 ? "" : "s"}; you chose ${got.length}`);
      return out;
    };
    if (!c.name) bad("name: give the character a name");

    const o = options(built);
    const className = pick("class", o.classes, "a class");
    const bgName = pick("background", o.backgrounds, "a background");
    const spName = pick("species", o.species, "a species");
    const cls = ix.cls(className), bg = ix.background(bgName), sp = ix.species(spName);

    // Species: lineage and size.
    let lineage = "", size = "";
    if (sp) {
      const lineages = o.lineages(spName);
      if (lineages.length) lineage = pick("lineage", lineages, `one of ${spName}'s lineages`) || "";
      else if (c.lineage) bad(`lineage: ${spName} has no lineages`);
      const sizes = o.sizes(spName);
      if (sizes.length === 1) size = sizes[0];
      else {
        const names = { S: "small", M: "medium" };
        const want = c.size && Object.keys(names).find((s) => same(s, c.size) || same(names[s], c.size));
        if (!want || !sizes.includes(want)) bad(`size: ${spName} can be ${sizes.map((s) => names[s] || s).join(" or ")}; choose one`);
        else size = want;
      }
    }

    // Ability scores.
    const base = {};
    for (const a of ABILITIES) {
      if (c[a] === undefined) bad(`${a}: give the ${a} score before background increases`);
      else base[a] = c[a];
    }
    const method = c.abilities;
    if (!METHODS.includes(method)) bad(`abilities: say how the scores were made: ${METHODS.join(", ")}${method ? meant(method, METHODS) : ""}`);
    else if (Object.keys(base).length === 6) {
      const scores = ABILITIES.map((a) => base[a]);
      if (method === "standard_array" && [...scores].sort((x, y) => y - x).join() !== STANDARD_ARRAY.join()) {
        bad(`abilities: the standard array is ${STANDARD_ARRAY.join(", ")}, one score each; these are ${scores.join(", ")}`);
      } else if (method === "point_buy") {
        const outside = ABILITIES.filter((a) => !(base[a] in POINT_COST));
        if (outside.length) bad(`abilities: point buy scores are 8 to 15; ${outside.map((a) => `${a} is ${base[a]}`).join(", ")}`);
        else {
          const spent = scores.reduce((n, s) => n + POINT_COST[s], 0);
          if (spent > POINTS) bad(`abilities: these scores cost ${spent} points; point buy has ${POINTS}`);
        }
      } else if (method === "rolled" && scores.some((s) => s < 3 || s > 18)) bad("abilities: rolled scores (4d6, dropping the lowest) are 3 to 18");
      else if (method === "manual" && scores.some((s) => s < 1 || s > 20)) bad("abilities: scores are 1 to 20");
    }
    // The background's increases: +2 and +1, or +1 to all three.
    const bonus = Object.fromEntries(ABILITIES.map((a) => [a, 0]));
    if (bg) {
      const allowed = bg.abilities || [];
      const plus1 = c.plus_1 || [];
      const named = [c.plus_2, ...plus1].filter(Boolean);
      for (const a of named) if (!allowed.includes(a)) bad(`plus_1/plus_2: ${quote(a)} isn't one of ${bgName}'s abilities (${allowed.join(", ")})${meant(a, allowed)}`);
      if (new Set(named).size !== named.length) bad("plus_1/plus_2: an ability is named twice");
      const ok = (c.plus_2 && plus1.length === 1) || (!c.plus_2 && plus1.length === 3);
      if (!ok && allowed.length) bad(`plus_2, plus_1: ${bgName} raises ${allowed.join(", ")}: give plus_2 and one plus_1, or three plus_1`);
      if (c.plus_2 && allowed.includes(c.plus_2)) bonus[c.plus_2] += 2;
      for (const a of plus1) if (allowed.includes(a)) bonus[a] += 1;
      for (const a of ABILITIES) if ((base[a] ?? 0) + bonus[a] > 20) bad(`${a}: ${base[a]} + ${bonus[a]} is over 20, the most a score can be`);
    }

    // Skills: the background's, plus the class's picks.
    let classSkills = [];
    if (cls) {
      const s = o.skills(className, bgName);
      for (const k of c.skills || []) if (s.known.some((x) => same(x, k))) bad(`skills: ${bgName} already gives ${k}; choose another`);
      classSkills = picks("skills", s.from, s.count, `${className} skill`);
    }

    // Weapon masteries.
    let masteries = [];
    if (cls) {
      const m = o.masteries(className);
      if (m.count) masteries = picks("masteries", m.from, m.count, "weapon to master");
      else if (c.masteries) bad(`masteries: a level 1 ${className} has no Weapon Mastery`);
    }

    // Languages: Common, any the species or background give, and two standard ones.
    let languages = [];
    if (sp && bg) {
      const l = languageChoices(ix, sp, bg);
      languages = [...l.given, ...picks("languages", l.standard, Math.min(l.count, l.standard.length), "standard language")];
    }

    // Equipment.
    const items = [];
    let gp = 0;
    const pickPool = [...(c.equipment_picks || [])];
    const takeEquipment = (owner, name, key) => {
      const opts = ix.equipment(owner, name);
      if (!opts.length) { if (c[key]) bad(`${key}: ${name} has no starting equipment in the rules data`); return; }
      const letters = opts.map((x) => x.option);
      const chosen = opts.find((x) => same(x.option, c[key] || ""));
      if (!chosen) { bad(`${key}: choose ${name}'s option ${letters.join(", ").replace(/, ([^,]*)$/, " or $1")}`); return; }
      gp += chosen.gp;
      for (const e of chosen.items) {
        if (e.item || e.other) { items.push({ name: e.item ? ix.item(e.item)?.name || e.item : e.other, quantity: e.quantity, note: e.note }); continue; }
        const from = o.pickFrom(e);
        const what = e.note || (e.choose_category || []).map((x) => ITEM_CATEGORIES[x]?.[1] || x).join(" or ");
        const at = pickPool.findIndex((p) => from.some((f) => same(f, p)));
        if (at < 0) { bad(`equipment_picks: ${name} option ${chosen.option} includes a choice (${what}): add one of ${from.slice(0, 12).join(", ")}${from.length > 12 ? ", …" : ""}`); continue; }
        const [p] = pickPool.splice(at, 1);
        items.push({ name: from.find((f) => same(f, p)), quantity: 1, note: e.note && e.choose ? null : e.note });
      }
    };
    if (cls) takeEquipment("class", className, "class_equipment");
    if (bg) takeEquipment("background", bgName, "background_equipment");
    for (const p of pickPool) bad(`equipment_picks: ${quote(p)} isn't a pick in the equipment chosen`);

    // Spells.
    let cantrips = [], spells = [];
    if (cls) {
      const s = o.spells(className);
      if (s.cantrips) cantrips = picks("cantrips", s.cantripList, s.cantrips, `${className} cantrip`);
      else if (c.cantrips) bad(`cantrips: a level 1 ${className} has no cantrips`);
      if (s.prepared) spells = picks("spells", s.spellList, s.prepared, `level 1 ${className} spell`);
      else if (c.spells) bad(`spells: a level 1 ${className} prepares no spells`);
    }

    if (problems.length) return { problems };

    // ---------------------------------------------------------------- the character
    const scores = Object.fromEntries(ABILITIES.map((a) => [a, base[a] + bonus[a]]));
    const proficiencies = [];
    const prof = (kind, name) => { if (!proficiencies.some((p) => p.kind === kind && same(p.name, name))) proficiencies.push({ kind, name }); };
    for (const a of cls.armor || []) prof("armor", capital(a));
    for (const w of cls.weapons || []) prof("weapon", capital(w));
    for (const t of [...(cls.tools || []), ...(bg.tools || [])]) prof("tool", t);
    for (const l of languages) prof("language", ix.language(l)?.name || l);
    for (const m of masteries) prof("mastery", m);

    const feat = bg.feat ? (ix.refs[`feats/${(bg.feat_ref || bg.feat).toLowerCase()}`]?.text ?? "") : null;
    const hp = Math.max(1, cls.hit_die + mod(scores.con));
    const character = {
      id: id ?? (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`),
      name: c.name, player: "", title: "", alignment: "", deity: "", size, species: spName, lineage, background: bgName, xp: 0,
      ...scores,
      max_hp: hp, current_hp: hp, temp_hp: 0, speed: sp.speed || 30, ac_bonus: 0, initiative_bonus: 0, inspiration: false,
      exhaustion: 0, death_successes: 0, death_failures: 0, combat_round: 0, long_rests: 0,
      cp: 0, sp: 0, ep: 0, gp, pp: 0, personality: "", ideals: "", bonds: "", flaws: "",
      appearance: "", backstory: "", notes: "", portrait: "", updated_at: now ?? "",
      classes: [{ class: className, subclass: "", level: 1 }],
      saves: [...(cls.saves || [])],
      skills: [...(bg.skills || []), ...classSkills].map((name) => ({ skill: ix.skill(name)?.name || name, expertise: false })),
      proficiencies,
      items: mergeItems(items).map((it) => {
        const ref = ix.item(it.name);
        // Worn from the start: armor and a shield the class is trained in; weapons ready to attack with.
        const equipped = !!ref && (isWeapon(ref) || (ARMOR_TYPE[ref.type] !== undefined && trainedArmor(cls, ref)));
        return { name: it.name, quantity: it.quantity, weight: null, equipped, attuned: false, notes: it.note || "" };
      }),
      spells: [
        ...cantrips.map((name) => ({ name, class: className, prepared: false, always_prepared: false, notes: "" })),
        ...spells.map((name) => ({ name, class: className, prepared: true, always_prepared: false, notes: "" })),
      ],
      features: bg.feat ? [{ name: bg.feat, source: "background", text: feat }] : [],
      ability_origins: Object.fromEntries(ABILITIES.map((a) => [a, { base: base[a], background: bonus[a] }])),
      conditions: [], money_log: [], journal: [], resources: [], spell_slots: {}, hit_dice_used: {}, casts: [], effects: [],
    };
    // Only one body armor is worn: the first.
    let worn = false;
    for (const it of character.items) {
      const t = ix.item(it.name)?.type;
      if (it.equipped && (t === "LA" || t === "MA" || t === "HA")) { if (worn) it.equipped = false; worn = true; }
    }
    for (const k of TEXT) if (c[k]) character[k] = c[k];
    return { problems: [], character };
  }

  // The same item twice (2 Daggers from the class, 2 from the background) is one entry.
  function mergeItems(items) {
    const out = [];
    for (const it of items) {
      const prev = out.find((x) => same(x.name, it.name) && (x.note || "") === (it.note || ""));
      if (prev) prev.quantity += it.quantity; else out.push({ ...it });
    }
    return out;
  }

  const problems = (choices, built) => check(choices, built).problems;
  function character(choices, built, opts) {
    const r = check(choices, built, opts);
    if (r.problems.length) throw new ChoiceError(r.problems);
    return r.character;
  }

  // ---------------------------------------------------------------- example
  // Choices for a class that pass: the first of everything, the standard
  // array in the class's order of need, and option A. A start to edit.
  function example(className, built) {
    const ix = index(built), o = options(built);
    const cls = ix.cls(className);
    if (!cls) throw new ChoiceError([`class: ${quote(className)} isn't a class in the rules data${meant(className, o.classes)}`]);
    const bg = ix.ref.backgrounds?.[0], sp = ix.ref.species?.[0];
    if (!bg || !sp) throw new ChoiceError(["the rules data needs a background and a species"]);
    // Highest scores to Strength for heavy armor (Chain Mail needs 13), then
    // the spellcasting ability and the saves.
    const heavy = (cls.armor || []).some((a) => same(a, "heavy"));
    const order = [...new Set([heavy ? "str" : null, cls.spellcasting_ability, ...(cls.saves || []), "con", "dex", ...ABILITIES].filter(Boolean))];
    const scores = Object.fromEntries(order.map((a, i) => [a, STANDARD_ARRAY[i]]));
    const s = o.skills(cls.name, bg.name), m = o.masteries(cls.name), sp1 = o.spells(cls.name), l = o.languages(sp.name, bg.name);
    const abilities = bg.abilities || [];
    const up = [...abilities].sort((a, b) => scores[b] - scores[a]);
    const choices = {
      name: `Example ${cls.name}`, class: cls.name, background: bg.name, species: sp.name,
      ...(sp.variants?.length ? { lineage: sp.variants[0] } : {}),
      ...(o.sizes(sp.name).length > 1 ? { size: "medium" } : {}),
      abilities: "standard_array", ...Object.fromEntries(ABILITIES.map((a) => [a, scores[a]])),
      ...(up.length === 3 && scores[up[0]] <= 13 ? { plus_2: up[0], plus_1: [up[1]] } : { plus_1: up.slice(0, 3) }),
      skills: s.from.slice(0, s.count),
      ...(m.count ? { masteries: m.from.slice(0, m.count) } : {}),
      languages: l.standard.slice(0, l.count),
    };
    const picks = [];
    for (const [owner, name, key] of [["class", cls.name, "class_equipment"], ["background", bg.name, "background_equipment"]]) {
      const opts = ix.equipment(owner, name);
      if (!opts.length) continue;
      choices[key] = opts[0].option;
      for (const e of opts[0].items) if (e.choose || e.choose_category) { const f = o.pickFrom(e); if (f.length) picks.push(f[0]); }
    }
    if (picks.length) choices.equipment_picks = picks;
    if (sp1.cantrips) choices.cantrips = sp1.cantripList.slice(0, sp1.cantrips);
    if (sp1.prepared) choices.spells = sp1.spellList.slice(0, sp1.prepared);
    return choices;
  }

  return { problems, character, options, example, ChoiceError, FIELDS, METHODS, STANDARD_ARRAY, POINT_COST, POINTS };
})();

if (typeof module !== "undefined" && module.exports) module.exports = Create;
