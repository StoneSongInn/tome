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
 * built is what Rules.build returns. The rules are the SRD 5.2.1's, from
 * level 1 to 20, with up to three classes. No DOM: the wizard on the start
 * screen and scripts/make-sheet.js both use it.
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
  // "weapon to master" -> "weapons to master", "spell for a feat" -> "spells for a feat"
  const plural = (what) => (/ (to|for) /.test(what) ? what.replace(/ (to|for) /, "s $1 ") : `${what}s`);
  const lc = (s) => String(s).trim().toLowerCase();
  const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const mod = (score) => Math.floor((score - 10) / 2);

  const STANDARD_ARRAY = [15, 14, 13, 12, 10, 8];
  const POINT_COST = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
  const POINTS = 27;
  const METHODS = ["standard_array", "point_buy", "rolled", "manual"];
  const HP_METHODS = ["fixed", "rolled"];
  const TEXT = ["player", "alignment", "deity", "personality", "ideals", "bonds", "flaws", "appearance", "backstory", "notes"];
  // The XP each character level starts at.
  const XP = [0, 300, 900, 2700, 6500, 14000, 23000, 34000, 48000, 64000, 85000, 100000,
    120000, 140000, 165000, 195000, 225000, 265000, 305000, 355000];
  // The choices of each class: the first, then "_2" and "_3" for multiclassing.
  const SLOTS = [1, 2, 3].map((n) => {
    const s = n === 1 ? "" : `_${n}`;
    return { n, class: `class${s}`, level: `level${s}`, subclass: `subclass${s}`, cantrips: `cantrips${s}`, spells: `spells${s}`, skills: `skills${s}` };
  });

  // Every key a choices file can have, with its type.
  const FIELDS = {
    name: "string", background: "string", species: "string", lineage: "string", size: "string",
    abilities: "string", str: "int", dex: "int", con: "int", int: "int", wis: "int", cha: "int",
    plus_2: "string", plus_1: "strings", masteries: "strings", languages: "strings",
    class_equipment: "string", background_equipment: "string", equipment_picks: "strings",
    hp_method: "string", hp_rolls: "ints", feats: "strings", improvements: "strings",
    feat_list: "string", feat_ability: "string", feat_cantrips: "strings", feat_spells: "strings",
    species_skills: "strings", species_feat: "string", feat_proficiencies: "strings", species_feat_proficiencies: "strings",
    species_feat_list: "string", species_feat_ability: "string", species_feat_cantrips: "strings", species_feat_spells: "strings",
    ...Object.fromEntries(SLOTS.flatMap((s) => [[s.class, "string"], [s.level, "int"], [s.subclass, "string"], [s.cantrips, "strings"],
      [s.spells, "strings"], [s.skills, "strings"]])),
    ...Object.fromEntries(TEXT.map((k) => [k, "string"])),
  };
  const ordinal = (n) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th"}`;
  const FEAT_NAME = { origin: "Origin", general: "General", fighting_style: "Fighting Style", epic_boon: "Epic Boon" };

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
      offline: built?.offline || {},
      feat: (n) => find(ref.feats, n),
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

  // What a class gives at a class level: cantrips, prepared spells, the
  // highest spell level it prepares, and weapons to master.
  function atLevel(cls, level = 1) {
    const slots = cls?.spell_slots?.[level - 1] || [];
    let maxSpell = 0;
    slots.forEach((n, i) => { if (n > 0) maxSpell = i + 1; });
    // Pact slots without data: their level is half the class level, rounded up, up to 5 (as the sheet works it out).
    if (cls?.caster_progression === "pact" && !maxSpell) maxSpell = Math.min(5, Math.ceil(level / 2));
    let masteries = 0;
    for (const [lvl, n] of Object.entries(cls?.weapon_masteries || {})) if (Number(lvl) <= level) masteries = Math.max(masteries, n);
    return { cantrips: cls?.cantrips?.[level - 1] || 0, prepared: cls?.prepared_spells?.[level - 1] || 0, maxSpell, masteries };
  }

  // The class level a class's subclass is chosen at: its "… Subclass"
  // feature, or 3.
  function subclassLevel(ix, cls) {
    const feature = (ix.offline.class_features || []).find((f) => !f.subclass && same(f.class, cls?.name) && same(f.name, cls?.subclass_title || "-"));
    return feature?.level ?? 3;
  }

  // Class features that raise scores (Primal Champion) for classes at their
  // levels: [{name, class, level, raises, by, max}].
  function scoreFeatures(ix, classes) {
    return reachedFeatures(ix, classes).filter((f) => f.raises?.length).map((f) => ({ name: f.name, class: f.class, level: f.level, raises: f.raises, by: f.raise_by, max: f.raise_max }));
  }
  // The class and subclass features classes ([{class, level, subclass}]) have reached.
  function reachedFeatures(ix, classes) {
    return (ix.offline.class_features || []).filter((f) => classes.some((x) => same(x.class, f.class) && f.level <= x.level
      && (!f.subclass || same(f.subclass, x.subclass || ""))));
  }
  // Hit points from features such as Draconic Resilience: so many per level of
  // their class. Returns [{name, class, per, levels}].
  function hpFeatures(ix, classes) {
    return reachedFeatures(ix, classes).filter((f) => f.hp_per_level)
      .map((f) => ({ name: f.name, class: f.class, per: f.hp_per_level, levels: classes.find((x) => same(x.class, f.class)).level }));
  }
  // Apply them to scores (an object of ability -> score): each up to its max,
  // never lowering a score already above it. Returns the scores.
  function applyScoreFeatures(features, scores) {
    const out = { ...scores };
    for (const f of features) for (const a of f.raises) if (out[a] < f.max) out[a] = Math.min(f.max, out[a] + f.by);
    return out;
  }

  // Tools a proficiency of your choice can be (artisan's tools, gaming sets,
  // instruments, other tools), by name.
  const TOOL_TYPES = ["AT", "GS", "INS", "T"];
  const toolNames = (ix) => (ix.ref.items || []).filter((i) => TOOL_TYPES.includes(i.type)).map((i) => i.name);
  // Skill or tool proficiencies a feat lets the player choose (Skilled): how
  // many, and what's left to choose from given what the character knows.
  function proficiencyChoice(ix, featName, known) {
    const fc = featName ? R.featChoice(featName, (ix.ref.feats || []).map((f) => f.name)) : null;
    const n = (fc && ix.feat(fc.feat)?.proficiency_choices) || 0;
    if (!n) return null;
    const from = [...(ix.ref.skills || []).map((s) => s.name), ...toolNames(ix)].filter((x) => !known.some((k) => same(k, x)));
    return { feat: fc.feat, count: n, from };
  }
  // Check picks for it under key; returns {skills, tools}.
  function proficiencyPicks(ix, choice, list, key, known, bad) {
    const out = { skills: [], tools: [] };
    list = list || [];
    if (!choice) return out;
    const seen = [];
    for (const x of list) {
      const skill = ix.skill(x)?.name, tool = toolNames(ix).find((t) => same(t, x));
      if (!skill && !tool) bad(`${key}: ${quote(x)} isn't a skill or tool in the rules data${meant(x, choice.from)}`);
      else if (known.some((k) => same(k, skill || tool))) bad(`${key}: the character already has ${skill || tool}; choose another`);
      else if (seen.some((k) => same(k, skill || tool))) bad(`${key}: ${skill || tool} is listed twice`);
      else { seen.push(skill || tool); (skill ? out.skills : out.tools).push(skill || tool); }
    }
    if (list.length !== choice.count) bad(`${key}: choose ${choice.count} skills or tools for ${choice.feat}; you chose ${list.length}`);
    return out;
  }

  // The limited uses a character's class features and feats give, as the
  // sheet's Resources page tracks them: [{name, max, reset}]. Species traits
  // have no records, so the sheet offers those itself.
  const stepAt = (byLevel, level) => Object.entries(byLevel || {}).filter(([l]) => Number(l) <= level).sort((a, b) => a[0] - b[0]).at(-1)?.[1] || 0;
  function expectedUses(ix, ch) {
    const out = [];
    const total = (ch.classes || []).reduce((n, x) => n + (Number(x.level) || 0), 0);
    const pb = 2 + Math.floor((Math.max(1, total) - 1) / 4);
    const add = (f, level) => {
      if (!f?.uses_reset) return;
      const max = f.uses ? stepAt(f.uses, level) : f.uses_ability ? Math.max(1, mod(Number(ch[f.uses_ability]) || 10))
        : f.uses_proficiency ? pb : (f.uses_per_level || 0) * level;
      const name = f.uses_name || f.name;
      if (max && !out.some((u) => same(u.name, name))) out.push({ name, max, reset: f.uses_short_from && level >= f.uses_short_from ? "short" : f.uses_reset });
    };
    const classes = (ch.classes || []).map((x) => ({ class: x.class, level: Number(x.level) || 0, subclass: x.subclass || "" }));
    const seen = new Set();
    for (const f of reachedFeatures(ix, classes)) {
      const k = lc(`${f.class}/${f.name}`);
      if (!f.uses_reset || seen.has(k)) continue;
      seen.add(k);
      add(f, classes.find((x) => same(x.class, f.class)).level);
    }
    const featNames = (ix.ref.feats || []).map((f) => f.name);
    for (const feature of ch.features || []) {
      const fc = R.featChoice(feature.name, featNames);
      const feat = fc && ix.feat(fc.feat);
      if (!feat) continue;
      add(feat, total);
      // A feat's free casts: each of its leveled spells once per rest.
      if (feat.spell_free_cast) {
        for (const s of (ch.spells || []).filter((x) => x.class === feature.name && (ix.spell(x.name)?.level || 0) > 0)) {
          if (!out.some((u) => same(u.name, `Free ${s.name}`))) out.push({ name: `Free ${s.name}`, max: 1, reset: feat.spell_free_cast });
        }
      }
    }
    // The species' traits, from the character level each starts at.
    const level = Math.max(1, total);
    for (const t of ix.species(ch.species)?.traits || []) if (level >= (t.level || 1)) add(t, level);
    return out;
  }

  // The ability increases a feat gives, from its ability_increase text:
  // "+1 to 1 of Str/Dex" is one, "+2 to 1 of …, +1 to 2 of …" (Ability
  // Score Improvement) two, each +1 to one of the abilities named.
  function increases(feat) {
    const parts = [...String(feat?.ability_text || "").matchAll(/\+(\d+) to (\d+) of ([A-Za-z/]+)/g)];
    if (!parts.length) return { count: 0, from: [] };
    const from = [...new Set(parts.flatMap((p) => p[3].split("/").map((a) => a.toLowerCase().slice(0, 3))))].filter((a) => ABILITIES.includes(a));
    return { count: Math.max(...parts.map((p) => Number(p[1]) * Number(p[2]))), from };
  }

  // Whether a character meets a feat's prerequisite, as far as it can be
  // told: "Level 4+", "Strength 13 or Dexterity 13 or higher",
  // "Spellcasting or Pact Magic feature". Anything else is taken as met.
  function unmet(feat, { level, scores, casts }) {
    const out = [];
    for (const clause of String(feat?.prerequisite || "").split(";").map((s) => s.trim()).filter(Boolean)) {
      const lv = /^Level (\d+)\+$/i.exec(clause);
      if (lv) { if (level < Number(lv[1])) out.push(`level ${lv[1]}+`); continue; }
      const needs = [...clause.matchAll(/(Strength|Dexterity|Constitution|Intelligence|Wisdom|Charisma) (\d+)/gi)];
      if (needs.length) {
        if (scores && !needs.some((m) => scores[m[1].toLowerCase().slice(0, 3)] >= Number(m[2]))) out.push(clause);
        continue;
      }
      if (/spellcasting|pact magic/i.test(clause) && !casts) out.push(clause);
    }
    return out;
  }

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

  // What a background's feat grants in spells, or null.
  const featSpells = (ix, bg) => (bg?.feat ? featSpellsFor(ix, bg.feat) : null);
  // What a feat grants in spells, or null. printed is the feat as a
  // background names it: "Magic Initiate (Cleric)" fixes the Cleric list.
  function featSpellsFor(ix, printed) {
    const fc = R.featChoice(printed, (ix.ref.feats || []).map((f) => f.name));
    const feat = fc && ix.feat(fc.feat);
    if (!feat?.spell_lists?.length) return null;
    const fixed = fc.choice ? feat.spell_lists.find((l) => same(l, fc.choice)) || null : feat.spell_lists.length === 1 ? feat.spell_lists[0] : null;
    const of = (list, test) => (ix.ref.spells || []).filter((s) => s.classes.some((x) => same(x, list || "")) && test(s.level)).map((s) => s.name);
    return {
      name: printed, feat: feat.name, list: fixed, lists: fixed ? [fixed] : feat.spell_lists, abilities: feat.spell_abilities,
      cantrips: feat.spell_cantrips, spells: feat.spell_count, level: feat.spell_level, alwaysPrepared: feat.spells_always_prepared,
      cantripList: (list) => of(list, (l) => l === 0), spellList: (list) => (feat.spell_count ? of(list, (l) => l === feat.spell_level) : []),
    };
  }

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
      // A class's spells at a class level: how many, and from which.
      spells: (cls, level = 1) => {
        const c = ix.cls(cls), at = atLevel(c, level);
        const list = (lvl) => (ref.spells || []).filter((s) => s.classes.some((x) => same(x, c?.name)) && lvl(s.level)).map((s) => s.name);
        const cantripList = list((l) => l === 0), spellList = at.maxSpell ? list((l) => l >= 1 && l <= at.maxSpell) : [];
        // As many as the class gets, or every one the rules data has if fewer.
        return { cantrips: Math.min(at.cantrips, cantripList.length), prepared: Math.min(at.prepared, spellList.length), cantripList, spellList,
          maxSpell: at.maxSpell };
      },
      // Weapons to master: the most any of the classes gives (as the sheet
      // counts them), from the weapons the character is trained with.
      // classes is a class name (at level 1) or [{class, level}].
      masteries: (classes) => {
        const list = (typeof classes === "string" ? [{ class: classes, level: 1 }] : classes).map((x) => ({ ...x, ref: ix.cls(x.class) })).filter((x) => x.ref);
        const count = Math.max(0, ...list.map((x) => atLevel(x.ref, x.level).masteries));
        const weapons = (x, i) => [...(i === 0 ? x.ref.weapons || [] : x.ref.multiclass_weapons || [])];
        const trained = list.flatMap(weapons);
        const from = (ref.items || []).filter((i) => isWeapon(i) && i.mastery && trained.some((w) => same(w, i.weapon_category || "") || same(w, i.name))).map((i) => i.name);
        return { count: Math.min(count, from.length), from };
      },
      subclasses: (cls) => (ix.cls(cls)?.subclasses || []).map((s) => s.name),
      subclassLevel: (cls) => subclassLevel(ix, ix.cls(cls)),
      // The feats a character's levels grant, in order: [{class, level, category}].
      featGrants: (classes) => classes.flatMap((x) => (ix.cls(x.class)?.feat_grants || []).filter((g) => g.level <= x.level)
        .map((g) => ({ class: ix.cls(x.class).name, level: g.level, category: g.category }))),
      feats: (category) => (ref.feats || []).filter((f) => f.category === FEAT_NAME[category]).map((f) => f.name),
      increases: (feat) => increases(ix.feat(feat)),
      // A second or third class's skill picks.
      multiclassSkills: (cls, known = []) => {
        const c = ix.cls(cls);
        const from = skillOptions(ix, c).filter((x) => !known.some((k) => same(k, x)));
        return { count: Math.min(c?.multiclass_skill_count || 0, from.length), from };
      },
      hitDie: (cls) => ix.cls(cls)?.hit_die || 0,
      // The spells a background's origin feat grants, or null: how many,
      // from which lists (one when the background names it), with which
      // abilities, and the spells of a list to choose from.
      featSpells: (background) => featSpells(ix, ix.background(background)),
      // A species' skills of the player's choice and feat (the Human's
      // Skillful and Versatile): how many skills, and the feats to choose from.
      speciesTraits: (species) => {
        const s = ix.species(species);
        return { skills: s?.skill_count || 0, featCategory: s?.feat_category || null, feats: s?.feat_category ? options(built).feats(s.feat_category) : [] };
      },
      // The spells a feat grants, by its name, or null.
      featSpellsOf: (feat) => featSpellsFor(ix, feat),
      // Skills or tools a feat lets the player choose, given what the character
      // knows: {feat, count, from}, or null.
      proficiencyChoice: (feat, known = []) => proficiencyChoice(ix, feat, known),
    };
  }

  // ---------------------------------------------------------------- checks
  // The choices with known keys of the right types, values trimmed; empty
  // values count as left out. Problems go to bad.
  function readKeys(choices, fields, bad) {
    const c = {};
    for (const [k, v] of Object.entries(choices)) {
      const type = fields[k];
      if (!type) { bad(`unknown choice ${k}${meant(k, Object.keys(fields).filter((f) => !(f in choices)))}`); continue; }
      if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) continue;
      if (type === "string" && typeof v !== "string") bad(`${k}: want text, not ${JSON.stringify(v)}`);
      else if (type === "int" && !Number.isInteger(v)) bad(`${k}: want a whole number, not ${JSON.stringify(v)}`);
      else if (type === "strings" && !(Array.isArray(v) && v.every((x) => typeof x === "string"))) bad(`${k}: want a list of names, like ["a", "b"]`);
      else if (type === "ints" && !(Array.isArray(v) && v.every((x) => Number.isInteger(x)))) bad(`${k}: want a list of whole numbers, like [6, 4]`);
      else c[k] = typeof v === "string" ? v.trim() : v;
    }
    return c;
  }

  // Choosing from lists: pick is one name, picks a list of names each once,
  // exactly n of them (or all, if the rules data has fewer; null for any
  // number). Both return the names as the list writes them.
  function chooser(c, bad) {
    const pick = (k, list, what) => {
      if (c[k] === undefined) { bad(`${k}: choose ${what}${list.length ? ` (${list.slice(0, 12).join(", ")}${list.length > 12 ? ", …" : ""})` : ""}`); return null; }
      const found = list.find((x) => same(x, c[k]));
      if (!found) bad(`${k}: ${quote(c[k])} isn't ${what} in the rules data${meant(c[k], list)}`);
      return found ?? null;
    };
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
      if (n !== null && got.length !== n) bad(`${k}: choose ${n} ${n === 1 ? what : plural(what)}; you chose ${got.length}`);
      return out;
    };
    return { pick, picks };
  }

  // check returns the problems with the choices; when there are none it
  // also returns the character.
  function check(choices, built, { id, now } = {}) {
    const problems = [];
    const bad = (msg) => problems.push(msg);
    if (!isObject(choices)) return { problems: ["the choices aren't a JSON object"] };
    const ix = index(built);
    if (!ix.ref.classes?.length) return { problems: ["the rules data has no classes: choose rules data files first"] };

    const c = readKeys(choices, FIELDS, bad);
    const { pick, picks } = chooser(c, bad);
    if (!c.name) bad("name: give the character a name");

    const o = options(built);

    // Classes and levels: the first class, and up to two more.
    const classes = []; // {slot, name, ref, level, subclass}
    for (const s of SLOTS) {
      if (s.n > 1 && c[s.class] === undefined) {
        for (const k of [s.level, s.subclass, s.cantrips, s.spells, s.skills]) if (c[k] !== undefined) bad(`${k}: give ${s.class} too, or leave ${k} out`);
        continue;
      }
      const name = pick(s.class, o.classes, "a class");
      if (!name) continue;
      if (classes.some((x) => x.name === name)) { bad(`${s.class}: ${name} is already a class of this character`); continue; }
      const level = c[s.level] ?? (s.n === 1 ? 1 : null);
      if (level === null) { bad(`${s.level}: give the levels in ${name}`); continue; }
      if (level < 1 || level > 20) { bad(`${s.level}: levels are 1 to 20`); continue; }
      const ref = ix.cls(name);
      let subclass = "";
      const at = subclassLevel(ix, ref);
      const subs = ref.subclasses || [];
      if (level >= at && subs.length) {
        if (c[s.subclass] === undefined) bad(`${s.subclass}: a level ${level} ${name} has a ${ref.subclass_title || "subclass"}: choose one (${subs.map((x) => x.name).join(", ")})`);
        else {
          const found = subs.find((x) => same(x.name, c[s.subclass]) || same(x.short_name, c[s.subclass]));
          if (!found) bad(`${s.subclass}: ${quote(c[s.subclass])} isn't a ${name} subclass in the rules data${meant(c[s.subclass], subs.map((x) => x.name))}`);
          else subclass = found.short_name;
        }
      } else if (c[s.subclass] !== undefined) bad(`${s.subclass}: ${name} chooses a subclass at level ${at}`);
      classes.push({ slot: s, name, ref, level, subclass });
    }
    const total = classes.reduce((n, x) => n + x.level, 0);
    if (total > 20) bad(`level: the class levels add up to ${total}; a character is at most level 20`);
    const first = classes[0]?.slot.n === 1 ? classes[0] : null;
    const cls = first?.ref;
    const className = first?.name;

    const bgName = pick("background", o.backgrounds, "a background");
    const spName = pick("species", o.species, "a species");
    const bg = ix.background(bgName), sp = ix.species(spName);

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

    // Feats the levels grant (Ability Score Improvement is a General feat),
    // in order, and the ability increases they give.
    const grants = o.featGrants(classes.map((x) => ({ class: x.name, level: x.level })));
    const casts = classes.some((x) => x.ref.spellcasting_ability || x.ref.caster_progression);
    const feats = [];
    const raised = { ...bonus }; // background + feats, per ability
    const scoreNow = () => Object.fromEntries(ABILITIES.map((a) => [a, (base[a] ?? 0) + raised[a]]));
    const improvements = [...(c.improvements || [])];
    let used = 0;
    const describe = (g) => `${g.class} level ${g.level} (${FEAT_NAME[g.category] || g.category})`;
    const chosenFeats = c.feats || [];
    // An unknown class is its own problem: the feats can't be told until it's fixed.
    const known = SLOTS.every((s) => c[s.class] === undefined || classes.some((x) => x.slot === s));
    if (known && chosenFeats.length !== grants.length) {
      bad(grants.length
        ? `feats: choose ${grants.length} feat${grants.length > 1 ? "s" : ""}, in this order: ${grants.map(describe).join(", ")}; you chose ${chosenFeats.length}`
        : `feats: no level of this character grants a feat; leave feats out`);
    }
    grants.forEach((g, i) => {
      const want = chosenFeats[i];
      if (want === undefined) return;
      const list = o.feats(g.category);
      const name = list.find((f) => same(f, want));
      if (!name) { bad(`feats: ${quote(want)} (the ${ordinal(i + 1)}) isn't a ${FEAT_NAME[g.category] || g.category} feat for ${describe(g)}${meant(want, list)}`); return; }
      const feat = ix.feat(name);
      if (!feat.repeatable && (feats.some((f) => f.name === name) || same(bg?.feat_ref || "", name))) bad(`feats: ${name} can only be taken once`);
      const missing = unmet(feat, { level: total, scores: scoreNow(), casts });
      if (missing.length) bad(`feats: ${name} needs ${missing.join(" and ")}`);
      // Its increases, from the next improvements.
      const inc = increases(feat);
      const mine = improvements.slice(used, used + inc.count);
      used += inc.count;
      const cap = g.category === "epic_boon" ? 30 : 20;
      if (mine.length < inc.count) return; // counted below
      for (const a of mine) {
        if (!inc.from.includes(a)) { bad(`improvements: ${quote(a)} isn't an ability ${name} can raise (${inc.from.join(", ")})${meant(a, inc.from)}`); continue; }
        if ((base[a] ?? 0) + raised[a] + 1 > cap) bad(`improvements: ${name} would raise ${a} over ${cap}`);
        else raised[a] += 1;
      }
      feats.push({ name, category: g.category });
    });
    if (known && used !== improvements.length && chosenFeats.length === grants.length) {
      const sources = grants.map((g, i) => ({ name: chosenFeats[i], inc: increases(ix.feat(chosenFeats[i])) })).filter((x) => x.inc.count);
      bad(`improvements: the feats chosen raise ${used} abilit${used === 1 ? "y" : "ies"} by 1` +
        `${sources.length ? ` (${sources.map((x) => `${ix.feat(x.name)?.name || x.name}: ${x.inc.count} of ${x.inc.from.join("/")}`).join("; ")})` : ""}` +
        `: list ${used}, in feat order; you listed ${improvements.length}`);
    }
    // Then class features that raise scores (Primal Champion, at level 20).
    const scores = applyScoreFeatures(scoreFeatures(ix, classes.map((x) => ({ class: x.name, level: x.level, subclass: x.subclass }))), scoreNow());

    // Multiclassing: 13 in the primary abilities of every class.
    if (classes.length > 1) {
      for (const x of classes) {
        const need = x.ref.primary_abilities || [];
        if (!need.length) continue;
        const ok = x.ref.primary_either ? need.some((a) => scores[a] >= 13) : need.every((a) => scores[a] >= 13);
        if (!ok) bad(`${x.slot.class}: multiclassing needs ${need.map((a) => a.toUpperCase()).join(x.ref.primary_either ? " or " : " and ")} 13 or higher for ${x.name}`);
      }
    }

    // Skills: the background's, the first class's picks, and any a later class gives.
    let classSkills = [];
    const extraSkills = [];
    if (cls) {
      const s = o.skills(className, bgName);
      for (const k of c.skills || []) if (s.known.some((x) => same(x, k))) bad(`skills: ${bgName} already gives ${k}; choose another`);
      classSkills = picks("skills", s.from, s.count, `${className} skill`);
      for (const x of classes.slice(1)) {
        const m = o.multiclassSkills(x.name, [...s.known, ...classSkills, ...extraSkills]);
        if (m.count) extraSkills.push(...picks(x.slot.skills, m.from, m.count, `${x.name} skill`));
        else if (c[x.slot.skills]) bad(`${x.slot.skills}: multiclassing into ${x.name} gives no skill`);
      }
    }

    // Weapon masteries.
    let masteries = [];
    if (cls) {
      const m = o.masteries(classes.map((x) => ({ class: x.name, level: x.level })));
      if (m.count) masteries = picks("masteries", m.from, m.count, "weapon to master");
      else if (c.masteries) bad(`masteries: this character has no Weapon Mastery`);
    }

    // Languages: Common, any the species or background give, and two standard ones.
    let languages = [];
    if (sp && bg) {
      const l = languageChoices(ix, sp, bg);
      languages = [...l.given, ...picks("languages", l.standard, Math.min(l.count, l.standard.length), "standard language")];
    }

    // Equipment: the first class's and the background's.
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

    // Spells: each class's own, as a single-class character of its level would have.
    const spellsOut = [];
    for (const x of classes) {
      const s = o.spells(x.name, x.level);
      const what = `${x.name}`;
      if (s.cantrips) spellsOut.push(...picks(x.slot.cantrips, s.cantripList, s.cantrips, `${what} cantrip`).map((name) => ({ name, class: x.name, prepared: false })));
      else if (c[x.slot.cantrips]) bad(`${x.slot.cantrips}: a level ${x.level} ${x.name} has no cantrips`);
      const upTo = s.maxSpell > 1 ? `level 1–${s.maxSpell}` : "level 1";
      if (s.prepared) spellsOut.push(...picks(x.slot.spells, s.spellList, s.prepared, `${upTo} ${what} spell`).map((name) => ({ name, class: x.name, prepared: true })));
      else if (c[x.slot.spells]) bad(`${x.slot.spells}: a level ${x.level} ${x.name} prepares no spells`);
    }

    // A feat's spell choices (Magic Initiate), under prefix_list, _ability,
    // _cantrips and _spells: its list, ability, cantrips and spells.
    const featSpellChoices = (fsp, prefix, owner) => {
      const k = (s) => `${prefix}_${s}`;
      const out = { list: null, ability: null, cantrips: [], spells: [] };
      if (!fsp) {
        for (const s of ["list", "ability", "cantrips", "spells"]) if (c[k(s)] !== undefined) bad(`${k(s)}: ${owner} grants no spells; leave ${k(s)} out`);
        return out;
      }
      out.list = fsp.list;
      if (!out.list) out.list = pick(k("list"), fsp.lists, `the spell list for ${fsp.name}`);
      else if (c[k("list")] !== undefined && !same(c[k("list")], out.list)) bad(`${k("list")}: ${owner} uses the ${out.list} list; leave ${k("list")} out`);
      const ab = c[k("ability")];
      if (fsp.abilities.length === 1) out.ability = fsp.abilities[0];
      else if (ab === undefined) bad(`${k("ability")}: choose the ability ${fsp.name}'s spells are cast with: ${fsp.abilities.join(", ")}`);
      else if (!fsp.abilities.includes(lc(ab))) bad(`${k("ability")}: ${quote(ab)} isn't one of ${fsp.abilities.join(", ")}${meant(ab, fsp.abilities)}`);
      else out.ability = lc(ab);
      if (out.list) {
        if (fsp.cantrips) out.cantrips = picks(k("cantrips"), fsp.cantripList(out.list), fsp.cantrips, `${out.list} cantrip for ${fsp.name}`);
        if (fsp.spells) out.spells = picks(k("spells"), fsp.spellList(out.list), fsp.spells, `level ${fsp.level} ${out.list} spell for ${fsp.name}`);
      }
      return out;
    };
    // The background's origin feat.
    const fsp = bg ? featSpells(ix, bg) : null;
    const bgSpells = featSpellChoices(fsp, "feat", fsp ? `${bgName}'s ${fsp.name}` : bgName ? `${bgName}'s origin feat` : "the origin feat");
    const featList = bgSpells.list, featAbility = bgSpells.ability, featCantrips = bgSpells.cantrips, featSpellList = bgSpells.spells;

    // The species: skills of the player's choice, and a feat (the Human's Skillful and Versatile).
    let speciesSkills = [], speciesFeat = null;
    if (sp) {
      const t = o.speciesTraits(spName);
      if (t.skills) {
        const known = [...(bg?.skills || []), ...classSkills, ...extraSkills].map((n) => ix.skill(n)?.name || n);
        const from = (ix.ref.skills || []).map((s) => s.name).filter((n) => !known.some((k) => same(k, n)));
        for (const s of c.species_skills || []) if (known.some((k) => same(k, s))) bad(`species_skills: ${s} is already one of the character's skills; choose another`);
        speciesSkills = picks("species_skills", from, t.skills, `skill for ${spName}`);
      } else if (c.species_skills) bad(`species_skills: ${spName} gives no skill of your choice; leave species_skills out`);
      if (t.featCategory) {
        speciesFeat = pick("species_feat", t.feats, `${FEAT_NAME[t.featCategory] || t.featCategory} feat for ${spName}`);
        const feat = speciesFeat && ix.feat(speciesFeat);
        const bgFeat = bg?.feat ? R.featChoice(bg.feat, (ix.ref.feats || []).map((f) => f.name))?.feat : null;
        if (feat && !feat.repeatable && bgFeat && same(bgFeat, feat.name)) bad(`species_feat: ${bgName} already gives ${feat.name}, and it can only be taken once`);
        if (feat) {
          const missing = unmet(feat, { level: total, scores, casts });
          if (missing.length) bad(`species_feat: ${feat.name} needs ${missing.join(" and ")}`);
        }
      } else if (c.species_feat) bad(`species_feat: ${spName} gives no feat; leave species_feat out`);
    }
    const spFsp = speciesFeat ? featSpellsFor(ix, speciesFeat) : null;
    const spSpells = featSpellChoices(spFsp, "species_feat", speciesFeat || (spName ? `${spName}'s feat` : "the species' feat"));
    // A repeatable feat that grants spells (Magic Initiate) takes a different list each time.
    if (fsp && spFsp && same(fsp.feat, spFsp.feat) && featList && spSpells.list && same(featList, spSpells.list)) {
      bad(`species_feat_list: ${spFsp.feat} already has the ${featList} list from ${bgName}; choose a different list`);
    }
    const speciesFeature = speciesFeat ? (spFsp && !spFsp.list && spSpells.list ? `${speciesFeat} (${spSpells.list})` : speciesFeat) : null;

    // Skills or tools of the player's choice from the origin and species feats (Skilled).
    const knownProfs = [...(bg?.skills || []), ...classSkills, ...extraSkills, ...speciesSkills].map((n) => ix.skill(n)?.name || n)
      .concat(cls?.tools || [], bg?.tools || []);
    const featProfs = { skills: [], tools: [] }, speciesProfs = { skills: [], tools: [] };
    const bgChoice = proficiencyChoice(ix, bg?.feat, knownProfs);
    if (bgChoice) Object.assign(featProfs, proficiencyPicks(ix, bgChoice, c.feat_proficiencies, "feat_proficiencies", knownProfs, bad));
    else if (c.feat_proficiencies) bad(`feat_proficiencies: ${bgName ? `${bgName}'s origin feat` : "the origin feat"} gives no proficiencies of your choice; leave feat_proficiencies out`);
    const known2 = [...knownProfs, ...featProfs.skills, ...featProfs.tools];
    const spChoice = proficiencyChoice(ix, speciesFeat, known2);
    if (spChoice) Object.assign(speciesProfs, proficiencyPicks(ix, spChoice, c.species_feat_proficiencies, "species_feat_proficiencies", known2, bad));
    else if (c.species_feat_proficiencies) bad(`species_feat_proficiencies: ${speciesFeat || "the species' feat"} gives no proficiencies of your choice; leave species_feat_proficiencies out`);

    // Hit points: the first class's die at level 1, then fixed or rolled.
    const hpMethod = c.hp_method ?? "fixed";
    const dice = classes.flatMap((x, i) => Array.from({ length: x.level - (i === 0 ? 1 : 0) }, () => x.ref.hit_die));
    if (!HP_METHODS.includes(hpMethod)) bad(`hp_method: ${HP_METHODS.join(" or ")}${meant(hpMethod, HP_METHODS)}`);
    else if (hpMethod === "rolled") {
      const rolls = c.hp_rolls || [];
      if (rolls.length !== dice.length) bad(`hp_rolls: give ${dice.length} roll${dice.length === 1 ? "" : "s"}, one for each level after the first (${dice.map((d) => `d${d}`).join(", ")}); you gave ${rolls.length}`);
      rolls.forEach((r, i) => { if (dice[i] && (r < 1 || r > dice[i])) bad(`hp_rolls: the ${ordinal(i + 1)} roll is a d${dice[i]}: 1 to ${dice[i]}, not ${r}`); });
    } else if (c.hp_rolls) bad("hp_rolls: give them only with \"hp_method\": \"rolled\"");

    if (problems.length) return { problems };

    // ---------------------------------------------------------------- the character
    const proficiencies = [];
    const prof = (kind, name) => { if (!proficiencies.some((p) => p.kind === kind && same(p.name, name))) proficiencies.push({ kind, name }); };
    for (const a of cls.armor || []) prof("armor", capital(a));
    for (const w of cls.weapons || []) prof("weapon", capital(w));
    for (const t of [...(cls.tools || []), ...(bg.tools || []), ...featProfs.tools, ...speciesProfs.tools]) prof("tool", t);
    for (const x of classes.slice(1)) {
      for (const a of x.ref.multiclass_armor || []) prof("armor", capital(a));
      for (const w of x.ref.multiclass_weapons || []) prof("weapon", capital(w));
      for (const t of x.ref.multiclass_tools || []) prof("tool", t);
    }
    for (const l of languages) prof("language", ix.language(l)?.name || l);
    for (const m of masteries) prof("mastery", m);

    const featText = (n) => ix.refs[`feats/${String(n).toLowerCase()}`]?.text ?? "";
    const con = mod(scores.con);
    const rolls = hpMethod === "rolled" ? c.hp_rolls : dice.map((d) => d / 2 + 1);
    const hp = Math.max(1, cls.hit_die + con) + rolls.reduce((n, r) => n + Math.max(1, r + con), 0)
      + hpFeatures(ix, classes.map((x) => ({ class: x.name, level: x.level, subclass: x.subclass }))).reduce((n, f) => n + f.per * f.levels, 0);
    const character = {
      id: id ?? (globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`),
      name: c.name, player: "", title: "", alignment: "", deity: "", size, species: spName, lineage, background: bgName, xp: XP[total - 1],
      ...scores,
      max_hp: hp, current_hp: hp, temp_hp: 0, speed: sp.speed || 30, ac_bonus: 0, initiative_bonus: 0, inspiration: false,
      exhaustion: 0, death_successes: 0, death_failures: 0, combat_round: 0, long_rests: 0,
      cp: 0, sp: 0, ep: 0, gp, pp: 0, personality: "", ideals: "", bonds: "", flaws: "",
      appearance: "", backstory: "", notes: "", portrait: "", updated_at: now ?? "",
      classes: classes.map((x) => ({ class: x.name, subclass: x.subclass, level: x.level })),
      saves: [...(cls.saves || [])],
      skills: [...(bg.skills || []), ...classSkills, ...extraSkills, ...speciesSkills, ...featProfs.skills, ...speciesProfs.skills].map((name) => ({ skill: ix.skill(name)?.name || name, expertise: false })),
      proficiencies,
      items: mergeItems(items).map((it) => {
        const ref = ix.item(it.name);
        // Worn from the start: armor and a shield the class is trained in; weapons ready to attack with.
        const equipped = !!ref && (isWeapon(ref) || (ARMOR_TYPE[ref.type] !== undefined && trainedArmor(cls, ref)));
        return { name: it.name, quantity: it.quantity, weight: null, equipped, attuned: false, notes: it.note || "" };
      }),
      spells: [
        ...spellsOut.map((s) => ({ name: s.name, class: s.class, prepared: s.prepared, always_prepared: false, notes: "" })),
        // The origin feat's spells, with the feat as their source.
        ...featCantrips.map((name) => ({ name, class: bg.feat, prepared: false, always_prepared: false, notes: "" })),
        ...featSpellList.map((name) => ({ name, class: bg.feat, prepared: true, always_prepared: !!fsp.alwaysPrepared, notes: "" })),
        // The species feat's, the same way.
        ...spSpells.cantrips.map((name) => ({ name, class: speciesFeature, prepared: false, always_prepared: false, notes: "" })),
        ...spSpells.spells.map((name) => ({ name, class: speciesFeature, prepared: true, always_prepared: !!spFsp.alwaysPrepared, notes: "" })),
      ],
      features: [
        ...(bg.feat ? [{ name: bg.feat, source: "background", text: featText(bg.feat_ref || bg.feat),
          ...(featAbility ? { spell_ability: featAbility } : {}), ...(fsp && !fsp.list ? { spell_list: featList } : {}) }] : []),
        ...(speciesFeature ? [{ name: speciesFeature, source: "species", text: featText(speciesFeat), ...(spSpells.ability ? { spell_ability: spSpells.ability } : {}) }] : []),
        // Ability Score Improvement (a repeatable General feat of increases only) shows in the scores, not as a feature.
        ...feats.filter((f) => !(f.category === "general" && ix.feat(f.name).repeatable && increases(ix.feat(f.name)).count))
          .map((f) => ({ name: f.name, source: "feat", text: featText(f.name) })),
      ],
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
    character.resources = expectedUses(ix, character).map((u) => ({ name: u.name, max: u.max, used: 0, reset: u.reset }));
    // The choices it was made from, to rebuild it later; the free text only
    // matters on the sheet. Level up adds each level's choices.
    character.build = { choices: Object.fromEntries(Object.entries(c).filter(([k]) => k !== "name" && !TEXT.includes(k))), levels: [] };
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

  // ---------------------------------------------------------------- levelling up
  const LEVEL_FIELDS = {
    class: "string", subclass: "string", hp_method: "string", hp_roll: "int", feat: "string", improvements: "strings",
    cantrips: "strings", spells: "strings", masteries: "strings", skill: "strings", proficiencies: "strings",
  };
  const featName = (name) => String(name).replace(/ \(.*\)$/, ""); // "Magic Initiate (Cleric)" -> "Magic Initiate"

  // What the next level in a class brings a character: the choices it
  // needs, and what to choose from. className is a class the character
  // has, or a new one. Returns null when the class isn't in the rules data.
  function levelOptions(character, built, className) {
    const ix = index(built), o = options(built);
    const ref = ix.cls(className);
    if (!ref) return null;
    const classes = (character.classes || []).filter((x) => x.class);
    const mine = classes.find((x) => same(x.class, ref.name));
    const level = (mine?.level || 0) + 1;
    const total = classes.reduce((n, x) => n + (Number(x.level) || 0), 0) + 1;
    const scores = Object.fromEntries(ABILITIES.map((a) => [a, Number(character[a]) || 0]));
    const out = { class: ref.name, level, total, isNew: !mine, hitDie: ref.hit_die, problems: [] };
    if (total > 20) out.problems.push(`class: the character is already level ${total - 1}; 20 is the most`);
    if (level > 20) out.problems.push(`class: ${ref.name} is already level 20`);

    // A new class: the multiclassing prerequisite, for it and every class the character has.
    if (!mine && classes.length) {
      out.prerequisites = [...classes.map((x) => ix.cls(x.class)).filter(Boolean), ref].map((c) => {
        const need = c.primary_abilities || [];
        const ok = !need.length || (c.primary_either ? need.some((a) => scores[a] >= 13) : need.every((a) => scores[a] >= 13));
        return { class: c.name, need, either: !!c.primary_either, ok };
      });
      for (const p of out.prerequisites.filter((x) => !x.ok)) {
        out.problems.push(`class: multiclassing needs ${p.need.map((a) => a.toUpperCase()).join(p.either ? " or " : " and ")} 13 or higher for ${p.class}`);
      }
    }

    // Subclass, when this level reaches it and there's none yet.
    const at = subclassLevel(ix, ref);
    out.subclasses = level >= at && !mine?.subclass && ref.subclasses?.length ? ref.subclasses.map((s) => s.name) : [];
    out.subclassTitle = ref.subclass_title || "Subclass";

    // A feat this level grants.
    const grant = (ref.feat_grants || []).find((g) => g.level === level);
    if (grant) {
      const taken = (character.features || []).map((f) => featName(f.name));
      out.feat = {
        category: grant.category, categoryName: FEAT_NAME[grant.category] || grant.category,
        from: o.feats(grant.category).filter((n) => ix.feat(n)?.repeatable || !taken.some((t) => same(t, n))),
      };
    }

    // Spells: what the class's counts grow by, from the spells not yet known for it.
    const before = mine ? o.spells(ref.name, level - 1) : { cantrips: 0, prepared: 0 };
    const now = o.spells(ref.name, level);
    const known = (character.spells || []).filter((s) => same(s.class || "", ref.name)).map((s) => s.name);
    const fresh = (list) => list.filter((n) => !known.some((k) => same(k, n)));
    const cantripFrom = fresh(now.cantripList), spellFrom = fresh(now.spellList);
    out.cantrips = { count: Math.min(Math.max(0, now.cantrips - before.cantrips), cantripFrom.length), from: cantripFrom };
    out.spells = { count: Math.min(Math.max(0, now.prepared - before.prepared), spellFrom.length), from: spellFrom, maxSpell: now.maxSpell };

    // Weapon Mastery: what the count grows by, from weapons not mastered yet.
    const list = (extra) => classes.map((x) => ({ class: x.class, level: same(x.class, ref.name) ? level : Number(x.level) || 1 })).concat(extra);
    const mBefore = o.masteries(classes.map((x) => ({ class: x.class, level: Number(x.level) || 1 })));
    const mAfter = o.masteries(list(mine ? [] : [{ class: ref.name, level }]));
    const mastered = (character.proficiencies || []).filter((p) => p.kind === "mastery").map((p) => p.name);
    const masteryFrom = mAfter.from.filter((n) => !mastered.some((m) => same(m, n)));
    out.masteries = { count: Math.min(Math.max(0, mAfter.count - mBefore.count), masteryFrom.length), from: masteryFrom };

    // A new class's multiclass skill.
    const skills = (character.skills || []).map((s) => s.skill);
    out.skill = !mine && classes.length ? o.multiclassSkills(ref.name, skills) : { count: 0, from: [] };
    // A character's first class: the whole class (level 1 isn't a level up).
    if (!classes.length) out.problems.push("class: the character has no class yet: make it with Make a character…, or choose its class on the sheet");
    return out;
  }

  // One more level for a character. Returns {problems} or {problems: [],
  // character, changes}; the character given isn't changed.
  function levelUp(character, choices, built) {
    const problems = [];
    const bad = (msg) => problems.push(msg);
    if (!isObject(choices)) return { problems: ["the choices aren't a JSON object"] };
    const ix = index(built), o = options(built);
    if (!ix.ref.classes?.length) return { problems: ["the rules data has no classes: choose rules data files first"] };
    const c = readKeys(choices, LEVEL_FIELDS, bad);
    const { pick, picks } = chooser(c, bad);
    const className = pick("class", o.classes, "a class");
    if (!className) return { problems };
    const lv = levelOptions(character, built, className);
    problems.push(...lv.problems);
    if (lv.problems.length) return { problems };
    const ref = ix.cls(className);
    const scores = Object.fromEntries(ABILITIES.map((a) => [a, Number(character[a]) || 0]));

    let subclass = null;
    if (lv.subclasses.length) {
      if (c.subclass === undefined) bad(`subclass: ${className} ${lv.level} gains its ${lv.subclassTitle}: choose one (${lv.subclasses.join(", ")})`);
      else {
        const found = (ref.subclasses || []).find((x) => same(x.name, c.subclass) || same(x.short_name, c.subclass));
        if (!found) bad(`subclass: ${quote(c.subclass)} isn't a ${className} subclass in the rules data${meant(c.subclass, lv.subclasses)}`);
        else subclass = found;
      }
    } else if (c.subclass !== undefined) bad(`subclass: ${className} ${lv.level} doesn't gain a subclass`);

    // The feat, its increases, and proficiencies it lets the player choose.
    let feat = null, featPicks = { skills: [], tools: [] };
    const raised = { ...scores };
    if (lv.feat) {
      if (c.feat === undefined) bad(`feat: ${className} ${lv.level} grants a ${lv.feat.categoryName} feat: choose one (${lv.feat.from.slice(0, 12).join(", ")})`);
      else {
        const all = o.feats(lv.feat.category);
        const name = all.find((n) => same(n, c.feat));
        if (!name) bad(`feat: ${quote(c.feat)} isn't a ${lv.feat.categoryName} feat${meant(c.feat, all)}`);
        else if (!lv.feat.from.includes(name)) bad(`feat: the character already has ${name}, and it can only be taken once`);
        else {
          feat = ix.feat(name);
          const casts = (character.classes || []).some((x) => ix.cls(x.class)?.spellcasting_ability) || !!ref.spellcasting_ability;
          const missing = unmet(feat, { level: lv.total, scores, casts });
          if (missing.length) bad(`feat: ${name} needs ${missing.join(" and ")}`);
          const inc = increases(feat);
          const got = c.improvements || [];
          if (got.length !== inc.count) {
            bad(inc.count ? `improvements: ${name} gives ${inc.count} increase${inc.count > 1 ? "s" : ""} of 1${inc.count > 1 ? " (name an ability twice for +2)" : ""}, from ${inc.from.join(", ")}: list ${inc.count}; you listed ${got.length}`
              : `improvements: ${name} raises no ability: leave improvements out`);
          }
          const known = [...(character.skills || []).map((s) => s.skill), ...(character.proficiencies || []).filter((p) => p.kind === "tool").map((p) => p.name)];
          const pc = proficiencyChoice(ix, name, known);
          if (pc) featPicks = proficiencyPicks(ix, pc, c.proficiencies, "proficiencies", known, bad);
          else if (c.proficiencies) bad(`proficiencies: ${name} gives no proficiencies of your choice; leave proficiencies out`);
          const cap = lv.feat.category === "epic_boon" ? 30 : 20;
          for (const a of got.slice(0, inc.count)) {
            if (!inc.from.includes(a)) bad(`improvements: ${quote(a)} isn't an ability ${name} can raise (${inc.from.join(", ")})${meant(a, inc.from)}`);
            else if (raised[a] + 1 > cap) bad(`improvements: ${name} would raise ${a} over ${cap}`);
            else raised[a] += 1;
          }
        }
      }
    } else {
      if (c.feat !== undefined) bad(`feat: ${className} ${lv.level} grants no feat`);
      if (c.improvements !== undefined) bad("improvements: only with a feat that raises a score");
      if (c.proficiencies !== undefined) bad("proficiencies: only with a feat that gives proficiencies of your choice");
    }

    // Hit points, with the Constitution modifier after the feat's increases.
    const method = c.hp_method ?? "fixed";
    let roll = ref.hit_die / 2 + 1;
    if (!HP_METHODS.includes(method)) bad(`hp_method: ${HP_METHODS.join(" or ")}${meant(method, HP_METHODS)}`);
    else if (method === "rolled") {
      if (c.hp_roll === undefined) bad(`hp_roll: roll a d${ref.hit_die} and give the result`);
      else if (c.hp_roll < 1 || c.hp_roll > ref.hit_die) bad(`hp_roll: a d${ref.hit_die} rolls 1 to ${ref.hit_die}, not ${c.hp_roll}`);
      else roll = c.hp_roll;
    } else if (c.hp_roll !== undefined) bad("hp_roll: give it only with \"hp_method\": \"rolled\"");

    const pickOrNone = (k, opt, what, none) => {
      if (opt.count) return picks(k, opt.from, opt.count, what);
      if (c[k] !== undefined) bad(`${k}: ${none}`);
      return [];
    };
    const cantrips = pickOrNone("cantrips", lv.cantrips, `new ${className} cantrip`, `${className} ${lv.level} gains no cantrips`);
    const spells = pickOrNone("spells", lv.spells, `new ${className} spell${lv.spells.maxSpell ? ` of level 1–${lv.spells.maxSpell}` : ""}`, `${className} ${lv.level} prepares no more spells`);
    const masteries = pickOrNone("masteries", lv.masteries, "new weapon to master", "this level gives no more Weapon Mastery");
    const skill = pickOrNone("skill", lv.skill, `${className} skill`, `multiclassing into ${className} gives no skill`);
    if (problems.length) return { problems };

    // ---------------------------------------------------------------- the levelled character
    const next = JSON.parse(JSON.stringify(character));
    const changes = [];
    if (lv.isNew) {
      next.classes.push({ class: className, subclass: subclass?.short_name || "", level: 1 });
      changes.push(`${className} 1: a new class (character level ${lv.total})`);
    } else {
      const mine = next.classes.find((x) => same(x.class, className));
      mine.level = lv.level;
      if (subclass) mine.subclass = subclass.short_name;
      changes.push(`${className} ${lv.level} (character level ${lv.total})`);
    }
    if (subclass) changes.push(`${lv.subclassTitle}: ${subclass.name}`);
    // Class features this level reaches that raise scores (Primal Champion).
    const mineNow = (character.classes || []).find((x) => same(x.class, className));
    const reached = scoreFeatures(ix, [{ class: className, level: lv.level, subclass: subclass?.short_name || mineNow?.subclass || "" }]).filter((f) => f.level === lv.level);
    const afterFeatures = applyScoreFeatures(reached, raised);
    for (const f of reached) {
      const ups = f.raises.filter((a) => afterFeatures[a] !== raised[a]).map((a) => `${a.toUpperCase()} ${raised[a]} → ${afterFeatures[a]}`);
      if (ups.length) changes.push(`${f.name}: ${ups.join(", ")}`);
    }
    Object.assign(raised, afterFeatures);
    for (const a of ABILITIES) next[a] = raised[a];
    // Hit points from features (Draconic Resilience): one level's worth, or
    // every level's when the feature arrives now.
    const featureHp = hpFeatures(ix, [{ class: className, level: lv.level, subclass: subclass?.short_name || mineNow?.subclass || "" }])
      .reduce((n, f) => n + f.per * (reachedFeatures(ix, [{ class: className, level: lv.level - 1, subclass: mineNow?.subclass || "" }]).some((g) => g.name === f.name) ? 1 : f.levels), 0);
    const gain = Math.max(1, roll + mod(raised.con)) + featureHp;
    // A higher Constitution modifier raises the hit points of every earlier level too.
    const conGain = (mod(raised.con) - mod(scores.con)) * (lv.total - 1);
    next.max_hp = (Number(next.max_hp) || 0) + gain + conGain;
    next.current_hp = (Number(next.current_hp) || 0) + gain + conGain;
    changes.push(`Hit points +${gain + conGain}${conGain ? ` (${gain} for the level, ${conGain} for the higher Constitution)` : method === "rolled" ? ` (rolled ${roll})` : ""}`);
    if ((Number(next.xp) || 0) < XP[lv.total - 1]) next.xp = XP[lv.total - 1];
    if (feat) {
      const ups = ABILITIES.filter((a) => raised[a] !== scores[a]).map((a) => `${a.toUpperCase()} ${scores[a]} → ${raised[a]}`);
      const asi = lv.feat.category === "general" && feat.repeatable && increases(feat).count;
      if (!asi) next.features.push({ name: feat.name, source: "feat", text: ix.refs[`feats/${feat.name.toLowerCase()}`]?.text ?? "" });
      changes.push(`${feat.name}${ups.length ? `: ${ups.join(", ")}` : ""}`);
    }
    const prof = (kind, name) => {
      if (next.proficiencies.some((p) => p.kind === kind && same(p.name, name))) return false;
      next.proficiencies.push({ kind, name });
      return true;
    };
    for (const s of featPicks.skills) next.skills.push({ skill: s, expertise: false });
    for (const t of featPicks.tools) prof("tool", t);
    if (featPicks.skills.length + featPicks.tools.length) changes.push(`Proficiencies from ${feat.name}: ${[...featPicks.skills, ...featPicks.tools].join(", ")}`);
    if (lv.isNew) {
      const added = [
        ...(ref.multiclass_armor || []).map((a) => (prof("armor", capital(a)) ? `${capital(a)} armor` : null)),
        ...(ref.multiclass_weapons || []).map((w) => (prof("weapon", capital(w)) ? `${capital(w)} weapons` : null)),
        ...(ref.multiclass_tools || []).map((t) => (prof("tool", t) ? t : null)),
      ].filter(Boolean);
      if (added.length) changes.push(`Training: ${added.join(", ")}`);
    }
    for (const s of skill) next.skills.push({ skill: ix.skill(s)?.name || s, expertise: false });
    if (skill.length) changes.push(`Skill: ${skill.join(", ")}`);
    for (const m of masteries) prof("mastery", m);
    if (masteries.length) changes.push(`Weapon Mastery: ${masteries.join(", ")}`);
    for (const n of cantrips) next.spells.push({ name: n, class: className, prepared: false, always_prepared: false, notes: "" });
    for (const n of spells) next.spells.push({ name: n, class: className, prepared: true, always_prepared: false, notes: "" });
    if (cantrips.length) changes.push(`Cantrips: ${cantrips.join(", ")}`);
    if (spells.length) changes.push(`Spells: ${spells.join(", ")}`);
    // Limited uses: new ones, and maximums and recharges that change. Uses
    // already spent stay spent; uses the rules don't know are left alone.
    const RESET_WORDS = { long: "back on a long rest", short: "back on a short rest", "short-one": "one back on a short rest" };
    next.resources = (next.resources || []).map((r) => ({ ...r }));
    for (const u of expectedUses(ix, next)) {
      const r = next.resources.find((x) => same(x.name, u.name));
      if (!r) {
        next.resources.push({ name: u.name, max: u.max, used: 0, reset: u.reset });
        changes.push(`New use: ${u.name} (${u.max}, ${RESET_WORDS[u.reset]})`);
        continue;
      }
      const what = [];
      if (r.max !== u.max) { what.push(`${r.max} → ${u.max}`); r.max = u.max; r.used = Math.min(Number(r.used) || 0, u.max); }
      if (r.reset !== u.reset) { what.push(RESET_WORDS[u.reset]); r.reset = u.reset; }
      if (what.length) changes.push(`${u.name}: ${what.join(", ")}`);
    }
    // Without its creation choices a character can't be rebuilt, so only a
    // character that has them records its levels.
    if (Array.isArray(next.build?.levels)) next.build.levels.push({ ...c, class: className });
    return { problems: [], character: next, changes };
  }

  // ---------------------------------------------------------------- rebuilding
  // The character made again from the choices it keeps (build): created, then
  // levelled up level by level. Returns {problems} or {problems: [], character}.
  function rebuild(character, built) {
    const b = character?.build;
    if (!isObject(b) || !isObject(b.choices) || !Array.isArray(b.levels)) {
      return { problems: ["the character has no choices kept: only a character made in the wizard or from choices can be rebuilt"] };
    }
    const made = check({ ...b.choices, name: character.name || "Unnamed" }, built, { id: character.id });
    if (made.problems.length) return { problems: made.problems.map((p) => `the choices it was made with: ${p}`) };
    let c = made.character;
    const start = c.classes.reduce((n, x) => n + x.level, 0);
    for (const [i, lv] of b.levels.entries()) {
      const up = levelUp(c, lv, built);
      if (up.problems.length) return { problems: up.problems.map((p) => `level ${start + i + 1}: ${p}`) };
      c = up.character;
    }
    return { problems: [], character: c };
  }

  // Where a sheet differs from its rebuild, in what the rules decide. Each
  // difference is {what, sheet, rules, text}: for a value, the sheet's and the
  // rules'; for a list, what only the sheet has and what only the rules give.
  // Play state (hit points, items, money, spells, conditions) is left out:
  // prepared spells and spellbooks change in play.
  const SCORE_NAME = { str: "Strength", dex: "Dexterity", con: "Constitution", int: "Intelligence", wis: "Wisdom", cha: "Charisma" };
  const PROFICIENCY_KINDS = { armor: "Armor training", weapon: "Weapons", tool: "Tools", language: "Languages", mastery: "Weapon Mastery" };
  function compare(sheet, rebuilt, built) {
    const ix = index(built);
    const out = [];
    const value = (what, s, r, name = (x) => x) => {
      const blank = (x) => x === undefined || x === null || x === "";
      if (blank(s) && blank(r)) return;
      if (typeof r === "number" ? Number(s) === r : same(s ?? "", r ?? "")) return;
      const show = (x) => (blank(x) ? "nothing" : String(name(x)));
      out.push({ what, sheet: s ?? null, rules: r ?? null, text: `${what}: ${show(s)} on the sheet; the choices give ${show(r)}.` });
    };
    const list = (what, s, r) => {
      const only = (a, b) => [...new Set(a.filter((x) => !b.some((y) => same(x, y))))];
      const extra = only(s, r), missing = only(r, s);
      if (!extra.length && !missing.length) return;
      const parts = [extra.length ? `${extra.join(", ")} on the sheet but not from the choices` : null,
        missing.length ? `${missing.join(", ")} from the choices but not on the sheet` : null].filter(Boolean);
      out.push({ what, sheet: extra, rules: missing, text: `${what}: ${parts.join("; ")}.` });
    };
    for (const [k, what] of [["species", "Species"], ["lineage", "Lineage"], ["background", "Background"]]) value(what, sheet[k], rebuilt[k]);
    value("Size", sheet.size, rebuilt.size, (x) => ({ S: "Small", M: "Medium" })[x] || x);
    const classLine = (c) => (c.classes || []).filter((x) => x.class).map((x) => `${x.class}${x.subclass ? ` (${x.subclass})` : ""} ${x.level}`).join(" / ");
    value("Classes", classLine(sheet), classLine(rebuilt));
    for (const a of ABILITIES) value(SCORE_NAME[a], sheet[a], rebuilt[a]);
    value("Maximum HP", sheet.max_hp, rebuilt.max_hp);
    value("Speed", sheet.speed, rebuilt.speed);
    list("Saving throws", (sheet.saves || []).map((a) => String(a).toUpperCase()), rebuilt.saves.map((a) => a.toUpperCase()));
    list("Skills", (sheet.skills || []).map((s) => s.skill), rebuilt.skills.map((s) => s.skill));
    const kinds = [...new Set([...Object.keys(PROFICIENCY_KINDS), ...(sheet.proficiencies || []).map((p) => p.kind)])];
    for (const kind of kinds) {
      const of = (c) => (c.proficiencies || []).filter((p) => p.kind === kind).map((p) => p.name);
      list(PROFICIENCY_KINDS[kind] || capital(String(kind)), of(sheet), of(rebuilt));
    }
    const feats = rebuilt.features.filter((f) => ["background", "species", "feat"].includes(f.source)).map((f) => f.name);
    const sheetFeats = (sheet.features || []).map((f) => f.name).filter((n) => feats.some((x) => same(x, n)) || ix.feat(featName(n)));
    list("Feats", sheetFeats, feats);
    const uses = [];
    for (const r of rebuilt.resources) {
      const s = (sheet.resources || []).find((x) => same(x.name, r.name));
      if (!s) uses.push(r.name);
      else value(`${r.name} uses`, s.max, r.max);
    }
    if (uses.length) out.push({ what: "Limited uses", sheet: [], rules: uses, text: `Limited uses: ${uses.join(", ")} from the choices but not on the sheet.` });
    return out;
  }

  // ---------------------------------------------------------------- example
  // Choices for a class at a level that pass: the first of everything, the
  // standard array in the class's order of need, option A, and Ability
  // Score Improvements to the class's best ability. A start to edit.
  function example(className, built, level = 1) {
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
    const s = o.skills(cls.name, bg.name), m = o.masteries([{ class: cls.name, level }]), spl = o.spells(cls.name, level), l = o.languages(sp.name, bg.name);
    const abilities = bg.abilities || [];
    const up = [...abilities].sort((a, b) => scores[b] - scores[a]);
    const choices = {
      name: `Example ${cls.name}`, class: cls.name, ...(level > 1 ? { level } : {}), background: bg.name, species: sp.name,
      ...(sp.variants?.length ? { lineage: sp.variants[0] } : {}),
      ...(o.sizes(sp.name).length > 1 ? { size: "medium" } : {}),
      abilities: "standard_array", ...Object.fromEntries(ABILITIES.map((a) => [a, scores[a]])),
      ...(up.length === 3 && scores[up[0]] <= 13 ? { plus_2: up[0], plus_1: [up[1]] } : { plus_1: up.slice(0, 3) }),
      skills: s.from.slice(0, s.count),
      ...(m.count ? { masteries: m.from.slice(0, m.count) } : {}),
      languages: l.standard.slice(0, l.count),
    };
    if (level >= subclassLevel(ix, cls) && cls.subclasses?.length) choices.subclass = cls.subclasses[0].name;
    const picks = [];
    for (const [owner, name, key] of [["class", cls.name, "class_equipment"], ["background", bg.name, "background_equipment"]]) {
      const opts = ix.equipment(owner, name);
      if (!opts.length) continue;
      choices[key] = opts[0].option;
      for (const e of opts[0].items) if (e.choose || e.choose_category) { const f = o.pickFrom(e); if (f.length) picks.push(f[0]); }
    }
    if (picks.length) choices.equipment_picks = picks;
    // Feats: the first of each grant's category the character qualifies for
    // (preferring Ability Score Improvement), raising the best abilities.
    const now = Object.fromEntries(ABILITIES.map((a) => [a, scores[a] + (choices.plus_2 === a ? 2 : 0) + (choices.plus_1.includes(a) ? 1 : 0)]));
    const feats = [], improvements = [];
    for (const g of o.featGrants([{ class: cls.name, level }])) {
      const list = o.feats(g.category).map((n) => ix.feat(n));
      const ok = list.filter((f) => (f.repeatable || !feats.includes(f.name)) && !unmet(f, { level, scores: now, casts: !!cls.spellcasting_ability }).length);
      const feat = ok.find((f) => f.repeatable && increases(f).count === 2) || ok[0];
      if (!feat) continue;
      feats.push(feat.name);
      const cap = g.category === "epic_boon" ? 30 : 20;
      for (let i = 0; i < increases(feat).count; i++) {
        const a = order.find((x) => increases(feat).from.includes(x) && now[x] < cap) ?? increases(feat).from[0];
        improvements.push(a);
        now[a] += 1;
      }
    }
    if (feats.length) choices.feats = feats;
    if (improvements.length) choices.improvements = improvements;
    if (spl.cantrips) choices.cantrips = spl.cantripList.slice(0, spl.cantrips);
    if (spl.prepared) choices.spells = spl.spellList.slice(0, spl.prepared);
    // The species' skills and feat: the first not already given, and the
    // first feat that grants no spells.
    const traits = o.speciesTraits(sp.name);
    if (traits.skills) {
      const known = [...(bg.skills || []), ...choices.skills].map((n) => ix.skill(n)?.name || n);
      choices.species_skills = (ix.ref.skills || []).map((s) => s.name).filter((n) => !known.some((k) => same(k, n))).slice(0, traits.skills);
    }
    if (traits.featCategory) {
      const bgFeat = R.featChoice(bg.feat || "", (ix.ref.feats || []).map((f) => f.name))?.feat;
      choices.species_feat = traits.feats.find((n) => !featSpellsFor(ix, n) && !same(n, bgFeat || "")) || traits.feats[0];
    }
    // Proficiencies of your choice from those feats: the first skills not had.
    const knownEx = [...(bg.skills || []), ...choices.skills, ...(choices.species_skills || [])].map((n) => ix.skill(n)?.name || n).concat(cls.tools || [], bg.tools || []);
    for (const [key, feat] of [["feat_proficiencies", bg.feat], ["species_feat_proficiencies", choices.species_feat]]) {
      const pc = proficiencyChoice(ix, feat, knownEx);
      if (pc) { choices[key] = pc.from.slice(0, pc.count); knownEx.push(...choices[key]); }
    }
    // The origin feat's spells: the first list, the best of its abilities.
    const fsp = featSpells(ix, bg);
    if (fsp) {
      const list = fsp.list || fsp.lists[0];
      if (!fsp.list) choices.feat_list = list;
      if (fsp.abilities.length > 1) choices.feat_ability = [...fsp.abilities].sort((a, b) => (now[b] ?? 0) - (now[a] ?? 0))[0];
      if (fsp.cantrips) choices.feat_cantrips = fsp.cantripList(list).slice(0, fsp.cantrips);
      if (fsp.spells) choices.feat_spells = fsp.spellList(list).slice(0, fsp.spells);
    }
    return choices;
  }

  return { problems, character, options, example, levelOptions, levelUp, rebuild, compare, ChoiceError, FIELDS, METHODS, HP_METHODS, STANDARD_ARRAY, POINT_COST, POINTS, XP };
})();

if (typeof module !== "undefined" && module.exports) module.exports = Create;
