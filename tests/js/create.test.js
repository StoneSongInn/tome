"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const Rules = require("../../web/static/rules.js");
const Create = require("../../web/static/create.js");

const root = path.join(__dirname, "..", "..");
const file = (rel) => ({ name: path.basename(rel), data: fs.readFileSync(path.join(root, rel)) });
const srd = Rules.build(Rules.load([file("tests/data/srd-5.2.1.jsonl")]));
const both = Rules.build(Rules.load([file("tests/data/srd-5.2.1.jsonl"), file("examples/homebrew.jsonl")]));

const FIGHTER = {
  name: "Warden of the Road", class: "Fighter", background: "Soldier", species: "Human", size: "medium",
  abilities: "standard_array", str: 15, dex: 13, con: 14, int: 8, wis: 12, cha: 10, plus_2: "str", plus_1: ["con"],
  skills: ["Perception", "Survival"], masteries: ["Greatsword", "Longbow", "Flail"], languages: ["Dwarvish", "Giant"],
  class_equipment: "A", background_equipment: "A", equipment_picks: ["Playing Cards"], feats: ["Defense"],
  species_skills: ["History"], species_feat: "Skilled", // the Human's Skillful and Versatile
  species_feat_proficiencies: ["Medicine", "Nature", "Cook's Utensils"], // Skilled's three
};
const problems = (changes) => Create.problems({ ...FIGHTER, ...changes }, srd).join("\n");

test("a level 1 fighter, as the SRD makes one", () => {
  const c = Create.character(FIGHTER, srd, { id: "w1", now: "2026-12-12 10:00:00" });
  assert.equal(c.id, "w1");
  assert.deepEqual([c.str, c.dex, c.con, c.int, c.wis, c.cha], [17, 13, 15, 8, 12, 10]);
  assert.deepEqual(c.ability_origins.str, { base: 15, background: 2 });
  assert.equal(c.max_hp, 12); // d10 + Con +2
  assert.equal(c.current_hp, 12);
  assert.deepEqual(c.classes, [{ class: "Fighter", subclass: "", level: 1 }]);
  assert.deepEqual(c.saves, ["str", "con"]);
  assert.deepEqual(c.skills.map((s) => s.skill), ["Athletics", "Intimidation", "Perception", "Survival", "History", "Medicine", "Nature"]);
  const prof = (kind) => c.proficiencies.filter((p) => p.kind === kind).map((p) => p.name);
  assert.deepEqual(prof("armor"), ["Light", "Medium", "Heavy", "Shield"]);
  assert.deepEqual(prof("language"), ["Common", "Dwarvish", "Giant"]);
  assert.deepEqual(prof("mastery"), ["Greatsword", "Longbow", "Flail"]);
  // Equipment: the class's option A and the background's, with the Gaming Set picked.
  const item = (n) => c.items.find((i) => i.name === n);
  assert.equal(item("Chain Mail").equipped, true);
  assert.equal(item("Javelin").quantity, 8);
  assert.equal(item("Playing Cards").notes, "the one chosen for the tool proficiency");
  assert.equal(item("Spear").equipped, true);
  assert.equal(c.gp, 4 + 14);
  assert.equal(c.features[0].name, "Savage Attacker");
  assert.ok(c.features[0].text.length > 20);
  assert.deepEqual(c.features.slice(1).map((f) => [f.name, f.source]), [["Skilled", "species"], ["Defense", "feat"]]); // Versatile, then the level 1 Fighting Style
  assert.equal(c.xp, 0);
  assert.equal(c.updated_at, "2026-12-12 10:00:00");
});

test("every SRD class's example makes a character", () => {
  for (const cls of srd.ref.classes) {
    const choices = Create.example(cls.name, srd);
    assert.deepEqual(Create.problems(choices, srd), [], cls.name);
    const c = Create.character(choices, srd);
    assert.equal(c.classes[0].class, cls.name);
    const l1 = Create.options(srd).spells(cls.name);
    const own = c.spells.filter((s) => s.class === cls.name); // not the origin feat's
    assert.equal(own.filter((s) => !s.prepared).length, l1.cantrips, `${cls.name} cantrips`);
    assert.equal(own.filter((s) => s.prepared).length, l1.prepared, `${cls.name} spells`);
  }
});

test("homebrew: other things, picks from a list, and a species' languages", () => {
  const choices = { ...Create.example("Lampwarden", both), background: "Lamplighter", species: "Mossfolk", lineage: "Riverbank Mossfolk",
    size: "small", plus_2: "wis", plus_1: ["dex"], class_equipment: "A", background_equipment: "A", equipment_picks: ["Patchwork Coat"],
    feat_ability: undefined, feat_cantrips: undefined, feat_spells: undefined }; // the Lamplighter's feat grants no spells
  const s = Create.options(both).skills("Lampwarden", "Lamplighter");
  assert.equal(s.from[0], "Quiet Step"); // the one class option the background doesn't give, then any skill
  choices.skills = s.from.slice(0, s.count);
  delete choices.languages;
  const left = Create.problems(choices, both);
  assert.match(left.join("\n"), /languages: choose 2 standard languages; you chose 0/);
  const c = Create.character({ ...choices, languages: Create.options(both).languages("Mossfolk", "Lamplighter").standard.slice(0, 2) }, both);
  assert.ok(c.proficiencies.some((p) => p.kind === "language" && p.name === "Tradecant"));
  assert.equal(c.size, "S");
  const item = (n) => c.items.filter((i) => i.name === n);
  assert.deepEqual(item("Flask of lamp oil").map((i) => i.quantity), [3]);
  assert.equal(item("Glass Lantern")[0].quantity, 3); // 2 from the class, 1 from the background
  assert.equal(item("Patchwork Coat").reduce((n, i) => n + i.quantity, 0), 2);
  assert.equal(item("Patchwork Coat").filter((i) => i.equipped).length, 1); // one body armor worn
});

test("problems name the choice and what would fix it", () => {
  assert.equal(problems({}), "");
  const { class: _, ...noClass } = FIGHTER;
  assert.match(Create.problems({ ...noClass, clas: "Fighter" }, srd).join("\n"), /unknown choice clas \(did you mean "class"\?\)/);
  assert.match(problems({ class: "Figther" }), /class: "Figther" isn't a class in the rules data \(did you mean "Fighter"\?\)/);
  assert.match(problems({ name: "" }), /name: give the character a name/);
  assert.match(problems({ species: "Elf" }), /lineage: choose one of Elf's lineages \(Drow Lineage, High Elf Lineage, Wood Elf Lineage\)/);
  assert.match(problems({ size: "huge" }), /size: Human can be small or medium/);
  assert.match(problems({ str: 16 }), /the standard array is 15, 14, 13, 12, 10, 8/);
  assert.match(problems({ abilities: "point_buy", str: 15, dex: 15, con: 15, int: 10 }), /these scores cost 35 points; point buy has 27/);
  assert.match(problems({ abilities: "point_buy", int: 7 }), /point buy scores are 8 to 15; int is 7/);
  assert.match(problems({ abilities: "rolled", str: 19 }), /rolled scores .* are 3 to 18/);
  assert.match(problems({ abilities: "best" }), /abilities: say how the scores were made/);
  assert.match(problems({ plus_1: ["con", "dex"] }), /give plus_2 and one plus_1, or three plus_1/);
  assert.match(problems({ plus_2: "cha" }), /"cha" isn't one of Soldier's abilities \(str, dex, con\)/);
  assert.match(problems({ abilities: "manual", str: 19 }), /str: 19 \+ 2 is over 20/);
  assert.match(problems({ skills: ["Athletics", "Survival"] }), /Soldier already gives Athletics; choose another/);
  assert.match(problems({ skills: ["Perception"] }), /skills: choose 2 Fighter skills; you chose 1/);
  assert.match(problems({ skills: ["Perception", "Arcana"] }), /"Arcana" isn't Fighter skill/);
  assert.match(problems({ masteries: ["Greatsword", "Greatsword", "Flail"] }), /"Greatsword" is listed twice/);
  assert.match(problems({ languages: ["Dwarvish", "Abyssal"] }), /"Abyssal" isn't standard language/);
  assert.match(problems({ class_equipment: "D" }), /class_equipment: choose Fighter's option A, B or C/);
  assert.match(problems({ equipment_picks: [] }), /Soldier option A includes a choice \(the one chosen for the tool proficiency\): add one of Playing Cards/);
  assert.match(problems({ equipment_picks: ["Playing Cards", "Lute"] }), /"Lute" isn't a pick in the equipment chosen/);
  assert.match(problems({ cantrips: ["Fire Bolt"] }), /a level 1 Fighter has no cantrips/);
  assert.match(problems({ str: "15" }), /str: want a whole number/);
  assert.throws(() => Create.character({ ...FIGHTER, class: "Nope" }, srd), (err) => err instanceof Create.ChoiceError && err.problems.length === 1);
  assert.deepEqual(Create.problems({ ...FIGHTER }, { ref: {} }), ["the rules data has no classes: choose rules data files first"]);
});

test("spells: the class list, at the levels a level 1 character can cast", () => {
  const wiz = Create.example("Wizard", srd);
  assert.match(Create.problems({ ...wiz, spells: [...wiz.spells.slice(1), "Cure Wounds"] }, srd).join("\n"), /"Cure Wounds" isn't level 1 Wizard spell/);
  assert.match(Create.problems({ ...wiz, spells: [...wiz.spells.slice(1), "Fireball"] }, srd).join("\n"), /"Fireball" isn't level 1 Wizard spell/);
  const warlock = Create.options(srd).spells("Warlock");
  assert.equal(warlock.prepared, 2);
  assert.ok(warlock.spellList.includes("Hex") || warlock.spellList.length > 3);
});

test("above level 1: subclass, feats and their increases, spells and hit points by level", () => {
  const choices = { ...FIGHTER, level: 8, subclass: "Champion", feats: ["Defense", "Ability Score Improvement", "Grappler", "Ability Score Improvement"],
    improvements: ["str", "con", "str", "dex", "dex"], masteries: ["Greatsword", "Longbow", "Flail", "Spear"] };
  const c = Create.character(choices, srd);
  assert.deepEqual(c.classes, [{ class: "Fighter", subclass: "Champion", level: 8 }]);
  assert.deepEqual([c.str, c.dex, c.con], [19, 15, 16]); // 17 +1 +1, 13 +2, 15 +1
  assert.deepEqual(c.ability_origins.str, { base: 15, background: 2 }); // feat increases show as "Other" on the sheet
  assert.equal(c.max_hp, 10 + 7 * 6 + 8 * 3); // d10, then 6 a level, plus Con +3 at every level
  assert.equal(c.xp, 34000);
  assert.deepEqual(c.features.map((f) => f.name), ["Savage Attacker", "Skilled", "Defense", "Grappler"]); // not Ability Score Improvement
  const rolled = Create.character({ ...choices, hp_method: "rolled", hp_rolls: [10, 1, 1, 1, 1, 1, 1] }, srd);
  assert.equal(rolled.max_hp, 10 + 10 + 6 * 1 + 8 * 3);

  const wiz = Create.character(Create.example("Wizard", srd, 5), srd);
  const own = wiz.spells.filter((s) => s.class === "Wizard");
  assert.equal(own.filter((s) => !s.prepared).length, 4);
  assert.equal(own.filter((s) => s.prepared).length, 9);
  const levels = own.filter((s) => s.prepared).map((s) => srd.ref.spells.find((x) => x.name === s.name).level);
  assert.ok(Math.max(...levels) <= 3);
  const warlock = Create.options(srd).spells("Warlock", 9);
  assert.equal(warlock.maxSpell, 5); // pact slots: half the level, rounded up, at most 5
});

test("every SRD class's example passes at every level", () => {
  for (const cls of srd.ref.classes) {
    for (let level = 1; level <= 20; level++) {
      const choices = Create.example(cls.name, srd, level);
      assert.deepEqual(Create.problems(choices, srd), [], `${cls.name} ${level}`);
    }
  }
  const boon = Create.character(Create.example("Barbarian", srd, 20), srd);
  assert.ok(boon.str > 20); // an Epic Boon can raise a score to 30
});

test("multiclassing: prerequisites, proficiencies, a skill, and hit dice of each class", () => {
  const choices = { ...FIGHTER, level: 3, subclass: "Champion", class_2: "Rogue", level_2: 2, skills_2: ["Stealth"], hp_method: "rolled", hp_rolls: [7, 8, 6, 5] };
  const c = Create.character(choices, srd);
  assert.deepEqual(c.classes.map((x) => [x.class, x.level]), [["Fighter", 3], ["Rogue", 2]]);
  assert.ok(c.proficiencies.some((p) => p.kind === "tool" && p.name === "Thieves' Tools"));
  assert.ok(c.skills.some((s) => s.skill === "Stealth"));
  assert.deepEqual(c.saves, ["str", "con"]); // the first class's only
  assert.equal(c.max_hp, 12 + (7 + 2) + (8 + 2) + (6 + 2) + (5 + 2));
  const p = (changes) => Create.problems({ ...choices, ...changes }, srd).join("\n");
  assert.match(p({ dex: 12, wis: 13 }), /class_2: multiclassing needs DEX 13 or higher for Rogue/);
  assert.match(p({ class_2: "Fighter" }), /class_2: Fighter is already a class of this character/);
  assert.match(p({ level_2: 18 }), /add up to 21; a character is at most level 20/);
  assert.match(p({ skills_2: [] }), /skills_2: choose 1 Rogue skill; you chose 0/);
  assert.match(p({ class_2: undefined, level_2: undefined, skills_2: undefined }), /hp_rolls: give 2 rolls, one for each level after the first \(d10, d10\); you gave 4/);
  assert.match(Create.problems({ ...FIGHTER, level_2: 3 }, srd).join("\n"), /level_2: give class_2 too/);
});

test("level problems say what to choose", () => {
  const p = (changes) => Create.problems({ ...FIGHTER, ...changes }, srd).join("\n");
  assert.match(p({ level: 3 }), /subclass: a level 3 Fighter has a Fighter Subclass: choose one \(Champion\)/);
  assert.match(p({ subclass: "Champion" }), /subclass: Fighter chooses a subclass at level 3/);
  assert.match(p({ level: 21 }), /level: levels are 1 to 20/);
  assert.match(p({ level: 4, subclass: "Champ" }), /"Champ" isn't a Fighter subclass in the rules data \(did you mean "Champion"\?\)/);
  assert.match(p({ level: 4, subclass: "Champion" }), /feats: choose 2 feats, in this order: Fighter level 1 \(Fighting Style\), Fighter level 4 \(General\); you chose 1/);
  assert.match(p({ feats: ["Alert"] }), /"Alert" \(the 1st\) isn't a Fighting Style feat for Fighter level 1/);
  assert.match(p({ level: 4, subclass: "Champion", feats: ["Defense", "Ability Score Improvement"] }), /improvements: the feats chosen raise 2 abilities by 1 \(Ability Score Improvement: 2 of str\/dex\/con\/int\/wis\/cha\): list 2/);
  assert.match(p({ level: 4, subclass: "Champion", feats: ["Defense", "Ability Score Improvement"], improvements: ["str", "str", "str"] }), /improvements: Ability Score Improvement would raise str over 20|list 2/);
  assert.match(p({ level: 4, subclass: "Champion", feats: ["Defense", "Grappler"], improvements: ["wis"] }), /"wis" isn't an ability Grappler can raise \(str, dex\)/);
  assert.match(p({ level: 4, subclass: "Champion", feats: ["Defense", "Defense"] }), /isn't a General feat/);
  assert.match(p({ hp_method: "average" }), /hp_method: fixed or rolled/);
  assert.match(p({ hp_rolls: [3] }), /hp_rolls: give them only with "hp_method": "rolled"/);
});

// ---------------------------------------------------------------- levelling up
const fighter3 = () => Create.character({ ...FIGHTER, level: 3, subclass: "Champion" }, srd);
const up = (c, choices) => Create.levelUp(c, choices, srd);

test("level up: Fighter 3 to 4 with Ability Score Improvement", () => {
  const before = fighter3();
  const r = up(before, { class: "Fighter", feat: "Ability Score Improvement", improvements: ["str", "con"], masteries: ["Spear"] });
  assert.deepEqual(r.problems, []);
  const c = r.character;
  assert.deepEqual(c.classes, [{ class: "Fighter", subclass: "Champion", level: 4 }]);
  assert.deepEqual([c.str, c.con], [18, 16]); // 17 +1, 15 +1: Con modifier +2 -> +3
  assert.equal(c.max_hp, before.max_hp + 6 + 3 + 3); // fixed 6 + Con 3, and +1 for each of the 3 earlier levels
  assert.equal(c.current_hp, before.current_hp + 12);
  assert.equal(c.xp, 2700);
  assert.ok(!c.features.some((f) => f.name === "Ability Score Improvement"));
  assert.ok(c.proficiencies.some((p) => p.kind === "mastery" && p.name === "Spear"));
  assert.match(r.changes.join("\n"), /Fighter 4 \(character level 4\)[\s\S]*Hit points \+12[\s\S]*STR 17 → 18, CON 15 → 16/);
  assert.equal(before.classes[0].level, 3); // the character given is unchanged
});

test("level up: a Wizard gains a spell level, prepared spells and a cantrip", () => {
  const wiz = Create.character(Create.example("Wizard", srd, 3), srd);
  const opts = Create.levelOptions(wiz, srd, "Wizard");
  assert.equal(opts.level, 4);
  assert.equal(opts.feat.categoryName, "General");
  assert.equal(opts.cantrips.count, 1);
  const wiz4 = up(wiz, { class: "Wizard", feat: "Ability Score Improvement", improvements: ["int", "int"],
    cantrips: opts.cantrips.from.slice(0, 1), spells: opts.spells.from.slice(0, opts.spells.count) }).character;
  const o5 = Create.levelOptions(wiz4, srd, "Wizard");
  assert.equal(o5.spells.maxSpell, 3);
  assert.ok(o5.spells.from.some((n) => srd.ref.spells.find((s) => s.name === n).level === 3));
  assert.ok(!o5.spells.from.some((n) => wiz4.spells.some((s) => s.name === n))); // only spells not known yet
  const r = up(wiz4, { class: "Wizard", spells: o5.spells.from.slice(-o5.spells.count) });
  assert.deepEqual(r.problems, []);
  assert.equal(r.character.spells.filter((s) => s.prepared && s.class === "Wizard").length, Create.options(srd).spells("Wizard", 5).prepared);
});

test("level up: multiclassing into Rogue", () => {
  const weak = Create.character({ ...FIGHTER, dex: 12, wis: 13 }, srd);
  assert.match(up(weak, { class: "Rogue" }).problems.join("\n"), /class: multiclassing needs DEX 13 or higher for Rogue/);
  const before = Create.character(FIGHTER, srd);
  const opts = Create.levelOptions(before, srd, "Rogue");
  assert.equal(opts.isNew, true);
  assert.deepEqual(opts.prerequisites.map((p) => [p.class, p.ok]), [["Fighter", true], ["Rogue", true]]);
  assert.match(up(before, { class: "Rogue" }).problems.join("\n"), /skill: choose 1 Rogue skill; you chose 0/);
  const r = up(before, { class: "Rogue", skill: ["Stealth"], hp_method: "rolled", hp_roll: 8 });
  assert.deepEqual(r.problems, []);
  const c = r.character;
  assert.deepEqual(c.classes.map((x) => [x.class, x.level]), [["Fighter", 1], ["Rogue", 1]]);
  assert.equal(c.max_hp, before.max_hp + 8 + 2);
  assert.ok(c.proficiencies.some((p) => p.kind === "tool" && p.name === "Thieves' Tools"));
  assert.ok(c.skills.some((s) => s.skill === "Stealth"));
  assert.match(r.changes.join("\n"), /Rogue 1: a new class[\s\S]*Training: Thieves' Tools/);
});

test("level up problems say what to choose", () => {
  const p = (c, choices) => up(c, choices).problems.join("\n");
  const f2 = Create.character({ ...FIGHTER, level: 2 }, srd);
  assert.match(p(f2, { class: "Fighter" }), /subclass: Fighter 3 gains its Fighter Subclass: choose one \(Champion\)/);
  assert.match(p(fighter3(), { class: "Fighter", feat: "Archery" }), /feat: "Archery" isn't a General feat/);
  assert.match(p(fighter3(), { class: "Fighter", feat: "Ability Score Improvement", improvements: ["str"], masteries: ["Spear"] }), /improvements: Ability Score Improvement gives 2 increases of 1 \(name an ability twice for \+2\), from str, dex, con, int, wis, cha: list 2; you listed 1/);
  assert.match(p(Create.character(FIGHTER, srd), { class: "Fighter", feat: "Alert" }), /feat: Fighter 2 grants no feat/);
  assert.match(p(Create.character(FIGHTER, srd), { class: "Fighter", hp_method: "rolled", hp_roll: 11 }), /hp_roll: a d10 rolls 1 to 10, not 11/);
  assert.match(p(Create.character(Create.example("Fighter", srd, 20), srd), { class: "Fighter" }), /already level 20/);
  assert.match(p(Create.character(FIGHTER, srd), { class: "Figther" }), /did you mean "Fighter"/);
});

test("levelling up one level at a time matches making the character at that level", () => {
  for (const cls of ["Fighter", "Wizard", "Warlock", "Paladin"]) {
    const target = Create.example(cls, srd, 12);
    let c = Create.character({ ...target, level: 1, subclass: undefined, feats: target.feats.slice(0, cls === "Fighter" ? 1 : 0),
      improvements: [], cantrips: Create.example(cls, srd, 1).cantrips, spells: Create.example(cls, srd, 1).spells,
      masteries: Create.example(cls, srd, 1).masteries }, srd);
    let fi = cls === "Fighter" ? 1 : 0, ii = 0;
    for (let level = 2; level <= 12; level++) {
      const o = Create.levelOptions(c, srd, cls);
      const choices = { class: cls };
      if (o.subclasses.length) choices.subclass = target.subclass;
      if (o.feat) {
        choices.feat = target.feats[fi++];
        const n = Create.options(srd).increases(choices.feat).count;
        choices.improvements = target.improvements.slice(ii, ii + n);
        ii += n;
      }
      for (const k of ["cantrips", "spells", "masteries"]) if (o[k].count) choices[k] = o[k].from.slice(0, o[k].count);
      const r = up(c, choices);
      assert.deepEqual(r.problems, [], `${cls} ${level}`);
      c = r.character;
    }
    const made = Create.character(target, srd);
    for (const k of ["max_hp", "xp", "str", "dex", "con", "int", "wis", "cha"]) assert.equal(c[k], made[k], `${cls} ${k}`);
    assert.deepEqual(c.classes, made.classes);
    for (const prepared of [true, false]) assert.equal(c.spells.filter((s) => s.prepared === prepared).length, made.spells.filter((s) => s.prepared === prepared).length, cls);
    assert.equal(c.proficiencies.filter((p) => p.kind === "mastery").length, made.proficiencies.filter((p) => p.kind === "mastery").length, cls);
  }
});

// ---------------------------------------------------------------- the origin feat's spells
test("the origin feat's spells: Magic Initiate (Cleric) for a Fighter", () => {
  const fsp = Create.options(srd).featSpells("Acolyte");
  assert.equal(fsp.list, "Cleric");
  assert.deepEqual([fsp.cantrips, fsp.spells, fsp.level], [2, 1, 1]);
  const base = { ...FIGHTER, background: "Acolyte", plus_2: "wis", plus_1: ["int"], skills: ["Athletics", "Perception"], equipment_picks: ["Amulet"] };
  const p = (changes) => Create.problems({ ...base, ...changes }, srd).join("\n");
  assert.match(p({}), /feat_ability: choose the ability Magic Initiate \(Cleric\)'s spells are cast with: int, wis, cha/);
  assert.match(p({}), /feat_cantrips: choose 2 Cleric cantrips for Magic Initiate \(Cleric\); you chose 0/);
  assert.match(p({}), /feat_spells: choose 1 level 1 Cleric spell for Magic Initiate \(Cleric\); you chose 0/);
  const choices = { ...base, feat_ability: "WIS", feat_cantrips: ["Guidance", "Sacred Flame"], feat_spells: ["Bless"] };
  assert.deepEqual(Create.problems(choices, srd), []);
  const c = Create.character(choices, srd);
  assert.deepEqual(c.features[0], { ...c.features[0], name: "Magic Initiate (Cleric)", spell_ability: "wis" });
  assert.equal(c.features[0].spell_list, undefined); // the list is in the name
  assert.deepEqual(c.spells.map((s) => [s.name, s.class, s.prepared, s.always_prepared]), [
    ["Guidance", "Magic Initiate (Cleric)", false, false], ["Sacred Flame", "Magic Initiate (Cleric)", false, false],
    ["Bless", "Magic Initiate (Cleric)", true, true]]);
  assert.match(p({ ...choices, feat_cantrips: ["Fire Bolt", "Light"] }), /"Fire Bolt" isn't Cleric cantrip for Magic Initiate \(Cleric\)/);
  assert.match(p({ ...choices, feat_spells: ["Cure Wounds", "Bless"] }), /choose 1 level 1 Cleric spell/);
  assert.match(p({ ...choices, feat_ability: "str" }), /feat_ability: "str" isn't one of int, wis, cha/);
  assert.match(p({ ...choices, feat_list: "Wizard" }), /Acolyte's Magic Initiate \(Cleric\) uses the Cleric list; leave feat_list out/);
  assert.match(problems({ feat_cantrips: ["Light"] }), /feat_cantrips: Soldier's origin feat grants no spells; leave feat_cantrips out/);
});

test("an origin feat that leaves its list to choose", () => {
  const extra = '{"kind":"source","title":"Test","license":"MIT"}\n{"kind":"background","name":"Wanderer","ability_scores":["str","dex","con"],"feat":"Magic Initiate","skills":["Survival","Stealth"]}\n';
  const built = Rules.build(Rules.load([file("tests/data/srd-5.2.1.jsonl"), { name: "w.jsonl", data: extra }]));
  const base = { ...FIGHTER, background: "Wanderer", background_equipment: undefined, equipment_picks: undefined, plus_2: "str", plus_1: ["con"],
    skills: ["Athletics", "Perception"], feat_ability: "int", feat_cantrips: ["Fire Bolt", "Light"], feat_spells: ["Magic Missile"] };
  assert.match(Create.problems(base, built).join("\n"), /feat_list: choose the spell list for Magic Initiate \(Cleric, Druid, Wizard\)/);
  const c = Create.character({ ...base, feat_list: "wizard" }, built);
  assert.deepEqual(c.features[0].spell_list, "Wizard");
  assert.equal(c.spells.find((s) => s.name === "Magic Missile").class, "Magic Initiate");
  const fsp = Create.options(built).featSpells("Wanderer");
  assert.equal(fsp.list, null);
  assert.deepEqual(fsp.lists, ["Cleric", "Druid", "Wizard"]);
});

// ---------------------------------------------------------------- species traits
test("the Human's Skillful and Versatile", () => {
  const t = Create.options(srd).speciesTraits("Human");
  assert.deepEqual([t.skills, t.featCategory], [1, "origin"]);
  assert.ok(t.feats.includes("Skilled") && !t.feats.includes("Grappler"));
  const c = Create.character(FIGHTER, srd);
  assert.ok(c.skills.some((s) => s.skill === "History"));
  assert.deepEqual(c.features.find((f) => f.name === "Skilled").source, "species");
  const p = (changes) => Create.problems({ ...FIGHTER, ...changes }, srd).join("\n");
  assert.match(p({ species_skills: undefined }), /species_skills: choose 1 skill for Human; you chose 0/);
  assert.match(p({ species_skills: ["Athletics"] }), /species_skills: Athletics is already one of the character's skills/);
  assert.match(p({ species_feat: undefined }), /species_feat: choose Origin feat for Human \(Alert, Magic Initiate, Savage Attacker, Skilled\)/);
  assert.match(p({ species_feat: "Grappler" }), /"Grappler" isn't Origin feat for Human/);
  assert.match(p({ species_feat: "Savage Attacker" }), /species_feat: Soldier already gives Savage Attacker, and it can only be taken once/);
  assert.match(Create.problems({ ...Create.example("Fighter", srd), species_skills: ["History"] }, srd).join("\n"), /species_skills: Dragonborn gives no skill of your choice/);
  // Every example with a Human passes.
  for (const cls of srd.ref.classes) {
    const ex = Create.example(cls.name, srd);
    const human = { ...ex, species: "Human", lineage: undefined, size: "medium" };
    const fix = Create.example(cls.name, { ...srd, ref: { ...srd.ref, species: srd.ref.species.filter((s) => s.name === "Human") } });
    assert.deepEqual(Create.problems({ ...human, species_skills: fix.species_skills, species_feat: fix.species_feat }, srd), [], cls.name);
  }
});

test("Magic Initiate as the Human's feat: its own list, ability and spells", () => {
  const acolyte = { ...FIGHTER, background: "Acolyte", plus_2: "wis", plus_1: ["int"], skills: ["Athletics", "Perception"], equipment_picks: ["Amulet"],
    feat_ability: "wis", feat_cantrips: ["Guidance", "Sacred Flame"], feat_spells: ["Bless"], species_skills: ["History"], species_feat: "Magic Initiate", species_feat_proficiencies: undefined };
  const p = (changes) => Create.problems({ ...acolyte, ...changes }, srd).join("\n");
  assert.match(p({}), /species_feat_list: choose the spell list for Magic Initiate \(Cleric, Druid, Wizard\)/);
  assert.match(p({ species_feat_list: "Cleric", species_feat_ability: "int", species_feat_cantrips: ["Light", "Thaumaturgy"], species_feat_spells: ["Command"] }),
    /species_feat_list: Magic Initiate already has the Cleric list from Acolyte; choose a different list/);
  const choices = { ...acolyte, species_feat_list: "Wizard", species_feat_ability: "int", species_feat_cantrips: ["Fire Bolt", "Light"], species_feat_spells: ["Shield"] };
  assert.deepEqual(Create.problems(choices, srd), []);
  const c = Create.character(choices, srd);
  assert.deepEqual(c.features.slice(0, 2).map((f) => [f.name, f.source, f.spell_ability]),
    [["Magic Initiate (Cleric)", "background", "wis"], ["Magic Initiate (Wizard)", "species", "int"]]);
  assert.deepEqual(c.spells.filter((s) => s.class === "Magic Initiate (Wizard)").map((s) => [s.name, s.always_prepared]), [["Fire Bolt", false], ["Light", false], ["Shield", true]]);
  assert.match(Create.problems({ ...FIGHTER, species_feat_ability: "int" }, srd).join("\n"), /species_feat_ability: Skilled grants no spells; leave species_feat_ability out/);
});

// ---------------------------------------------------------------- class features that raise scores
test("Primal Champion and Body and Mind raise two scores by 4, to at most 25", () => {
  for (const [cls, a, b] of [["Barbarian", "str", "con"], ["Monk", "dex", "wis"]]) {
    const at19 = Create.character(Create.example(cls, srd, 19), srd);
    const at20 = Create.character(Create.example(cls, srd, 20), srd);
    for (const k of [a, b]) assert.equal(at20[k], Math.min(25, at19[k] + 4), `${cls} ${k}`);
    const up = Create.levelUp(at19, { class: cls }, srd);
    assert.deepEqual(up.problems, []);
    assert.deepEqual([up.character[a], up.character[b]], [at20[a], at20[b]], cls);
    assert.ok(up.changes.some((c) => c.startsWith(cls === "Barbarian" ? "Primal Champion: STR" : "Body and Mind: DEX")), up.changes.join("; "));
    assert.equal(up.character.max_hp, at20.max_hp, `${cls} hit points`);
  }
  // Never past the maximum, and a score already there stays.
  const at19 = Create.character(Create.example("Barbarian", srd, 19), srd);
  const up = Create.levelUp({ ...at19, str: 23, con: 25 }, { class: "Barbarian" }, srd).character;
  assert.deepEqual([up.str, up.con], [25, 25]);
});

test("Draconic Resilience: a hit point per Sorcerer level, made or levelled", () => {
  const ex = (level) => ({ ...Create.example("Sorcerer", srd, level), ...(level >= 3 ? { subclass: "Draconic Sorcery" } : {}) });
  const [two, three] = [Create.character(ex(2), srd), Create.character(ex(3), srd)];
  assert.equal(three.max_hp, two.max_hp + 4 + 2 + 3); // d6 average, Con +2, and 3 for levels 1 to 3
  const o = Create.levelOptions(two, srd, "Sorcerer");
  const up = Create.levelUp(two, { class: "Sorcerer", subclass: "Draconic Sorcery", spells: o.spells.from.slice(0, o.spells.count) }, srd);
  assert.deepEqual(up.problems, []);
  assert.equal(up.character.max_hp, three.max_hp);
  const four = Create.levelUp(up.character, { class: "Sorcerer", feat: "Ability Score Improvement", improvements: ["cha", "cha"],
    ...(() => { const p = Create.levelOptions(up.character, srd, "Sorcerer"); return { cantrips: p.cantrips.from.slice(0, p.cantrips.count), spells: p.spells.from.slice(0, p.spells.count) }; })() }, srd);
  assert.deepEqual(four.problems, []);
  assert.equal(four.character.max_hp, three.max_hp + 4 + 2 + 1);
});

test("a Warlock's spell levels follow its pact slots", () => {
  for (const [level, most] of [[1, 1], [3, 2], [5, 3], [9, 5], [11, 5]]) {
    const o = Create.levelOptions(Create.character(Create.example("Warlock", srd, level - 1 || 1), srd), srd, "Warlock");
    if (level > 1) assert.equal(o.spells.maxSpell, most, `Warlock ${level}`);
    assert.deepEqual(Create.problems(Create.example("Warlock", srd, level), srd), [], `Warlock ${level}`);
  }
  // Data without pact slots still works it out.
  const bare = { ...srd, ref: { ...srd.ref, classes: srd.ref.classes.map((c) => (c.name === "Warlock" ? { ...c, spell_slots: undefined } : c)) } };
  assert.equal(Create.levelOptions(Create.character(Create.example("Warlock", bare, 8), bare), bare, "Warlock").spells.maxSpell, 5);
});

// ---------------------------------------------------------------- limited uses
test("a made character starts with its limited uses, full", () => {
  const fighter2 = Create.character({ ...FIGHTER, level: 2 }, srd);
  assert.deepEqual(fighter2.resources, [
    { name: "Second Wind", max: 2, used: 0, reset: "short-one" }, { name: "Action Surge", max: 1, used: 0, reset: "short" }]);
  const bard = Create.character(Create.example("Bard", srd, 5), srd);
  const bi = bard.resources.find((r) => r.name === "Bardic Inspiration");
  assert.deepEqual([bi.max, bi.reset], [Math.max(1, Math.floor((bard.cha - 10) / 2)), "short"]);
  // A feat's free cast: the Acolyte's Magic Initiate spell.
  const ex = Create.character(Create.example("Fighter", srd), srd);
  assert.ok(ex.resources.some((r) => r.name === `Free ${ex.spells.find((s) => s.class === "Magic Initiate (Cleric)" && s.prepared).name}`));
});

test("level up raises limited uses, adds new ones and keeps what's spent", () => {
  const fighter1 = Create.character(FIGHTER, srd);
  const up = Create.levelUp(fighter1, { class: "Fighter" }, srd);
  assert.ok(up.changes.includes("New use: Action Surge (1, back on a short rest)"), up.changes.join("; "));
  assert.deepEqual(up.character.resources.map((r) => r.name), ["Second Wind", "Action Surge"]);
  const barbarian = Create.character(Create.example("Barbarian", srd, 2), srd);
  barbarian.resources.find((r) => r.name === "Rage").used = 1;
  barbarian.resources.push({ name: "Lucky charm", max: 1, used: 1, reset: "long" }); // the player's own
  const three = Create.levelUp(barbarian, { class: "Barbarian", subclass: "Path of the Berserker" }, srd);
  assert.deepEqual(three.problems, []);
  assert.ok(three.changes.includes("Rage: 2 → 3"));
  assert.deepEqual(three.character.resources.find((r) => r.name === "Rage"), { name: "Rage", max: 3, used: 1, reset: "short-one" });
  assert.deepEqual(three.character.resources.find((r) => r.name === "Lucky charm"), { name: "Lucky charm", max: 1, used: 1, reset: "long" });
  assert.equal(barbarian.resources.find((r) => r.name === "Rage").max, 2); // the character passed in is unchanged
  const bard = Create.character(Create.example("Bard", srd, 4), srd);
  const o = Create.levelOptions(bard, srd, "Bard");
  const five = Create.levelUp(bard, { class: "Bard", cantrips: o.cantrips.from.slice(0, o.cantrips.count), spells: o.spells.from.slice(0, o.spells.count) }, srd);
  assert.ok(five.changes.includes("Bardic Inspiration: back on a short rest"));
});

// ---------------------------------------------------------------- proficiencies of your choice
test("Skilled: three skills or tools of your choice", () => {
  assert.deepEqual(Create.options(srd).proficiencyChoice("Skilled", ["Athletics"]).count, 3);
  assert.ok(!Create.options(srd).proficiencyChoice("Skilled", ["Athletics"]).from.includes("Athletics"));
  assert.equal(Create.options(srd).proficiencyChoice("Alert"), null);
  const c = Create.character(FIGHTER, srd);
  assert.ok(c.skills.some((s) => s.skill === "Nature") && c.proficiencies.some((p) => p.kind === "tool" && p.name === "Cook's Utensils"));
  const p = (v) => Create.problems({ ...FIGHTER, species_feat_proficiencies: v }, srd).join("\n");
  assert.match(p(undefined), /species_feat_proficiencies: choose 3 skills or tools for Skilled; you chose 0/);
  assert.match(p(["Medicine", "Nature"]), /choose 3 skills or tools for Skilled; you chose 2/);
  assert.match(p(["Medicine", "Nature", "Athletics"]), /the character already has Athletics; choose another/); // the Soldier's
  assert.match(p(["Medicine", "Nature", "History"]), /the character already has History/); // the Human's Skillful
  assert.match(p(["Medicine", "Medicine", "Nature"]), /Medicine is listed twice/);
  assert.match(p(["Medicine", "Nature", "Lockpicks"]), /"Lockpicks" isn't a skill or tool in the rules data/);
  assert.match(Create.problems({ ...FIGHTER, feat_proficiencies: ["Arcana"] }, srd).join("\n"), /feat_proficiencies: Soldier's origin feat gives no proficiencies of your choice/);
  // The example picks them when it chooses Skilled.
  const ex = Create.example("Fighter", { ...srd, ref: { ...srd.ref, species: srd.ref.species.filter((s) => s.name === "Human"),
    feats: srd.ref.feats.filter((f) => f.category !== "Origin" || f.name === "Skilled" || f.name === "Magic Initiate") } });
  assert.equal(ex.species_feat, "Skilled");
  assert.equal(ex.species_feat_proficiencies.length, 3);
});

test("a feat at level up that gives proficiencies of your choice", () => {
  const extra = '{"kind":"source","title":"Test","license":"MIT"}\n{"kind":"feat","name":"Well Travelled","category":"general","prerequisite":"Level 4+","proficiency_choices":2}\n';
  const built = Rules.build(Rules.load([file("tests/data/srd-5.2.1.jsonl"), { name: "t.jsonl", data: Buffer.from(extra) }]));
  const three = Create.character({ ...FIGHTER, level: 3, subclass: "Champion" }, built);
  const masteries = Create.levelOptions(three, built, "Fighter").masteries.from.slice(0, 1);
  const up = (proficiencies) => Create.levelUp(three, { class: "Fighter", feat: "Well Travelled", proficiencies, masteries }, built);
  assert.match(up(undefined).problems.join("\n"), /proficiencies: choose 2 skills or tools for Well Travelled; you chose 0/);
  assert.match(up(["Arcana", "Perception"]).problems.join("\n"), /the character already has Perception/);
  const ok = up(["Arcana", "Thieves' Tools"]);
  assert.deepEqual(ok.problems, []);
  assert.ok(ok.changes.includes("Proficiencies from Well Travelled: Arcana, Thieves' Tools"), ok.changes.join("; "));
  assert.ok(ok.character.skills.some((s) => s.skill === "Arcana") && ok.character.proficiencies.some((p) => p.name === "Thieves' Tools"));
  assert.match(Create.levelUp(three, { class: "Fighter", feat: "Ability Score Improvement", improvements: ["str", "str"], proficiencies: ["Arcana"], masteries }, built).problems.join("\n"),
    /proficiencies: Ability Score Improvement gives no proficiencies of your choice/);
  assert.match(Create.levelUp(Create.character(FIGHTER, built), { class: "Fighter", proficiencies: ["Arcana"] }, built).problems.join("\n"),
    /proficiencies: only with a feat that gives proficiencies of your choice/);
});

// ---------------------------------------------------------------- the choices kept
test("a character keeps the choices it was made and levelled with", () => {
  const c = Create.character({ ...FIGHTER, backstory: "Walked the roads.", notes: "  " }, srd);
  const { name: _name, ...mechanical } = FIGHTER;
  assert.deepEqual(c.build, { choices: mechanical, levels: [] }); // no name or free text
  const two = up(c, { class: "fighter", hp_method: "rolled", hp_roll: 7 }).character;
  assert.deepEqual(two.build.levels, [{ class: "Fighter", hp_method: "rolled", hp_roll: 7 }]);
  const three = up(two, { class: "Fighter", subclass: "Champion" }).character;
  assert.deepEqual(three.build.levels.map((l) => l.subclass ?? null), [null, "Champion"]);
  assert.equal(two.build.levels.length, 1); // the character given is unchanged
  // A sheet without its creation choices can't be rebuilt: level up doesn't start a record.
  const { build: _build, ...byHand } = c;
  assert.equal(up(byHand, { class: "Fighter" }).character.build, undefined);
});

// ---------------------------------------------------------------- rebuilding and comparing
// Level a character up to a level, taking the first of everything, and
// Ability Score Improvements (or a feat's increases) to its lowest score.
function climb(c, cls, to, built = srd) {
  while (c.classes.reduce((n, x) => n + x.level, 0) < to) {
    const o = Create.levelOptions(c, built, cls);
    const choices = { class: cls };
    if (o.subclasses.length) choices.subclass = o.subclasses[0];
    if (o.feat) {
      choices.feat = o.feat.from.includes("Ability Score Improvement") ? "Ability Score Improvement" : o.feat.from[0];
      const inc = Create.options(built).increases(choices.feat);
      const low = inc.from.slice().sort((a, b) => c[a] - c[b])[0];
      if (inc.count) choices.improvements = Array(inc.count).fill(low);
    }
    for (const k of ["cantrips", "spells", "masteries", "skill"]) if (o[k].count) choices[k] = o[k].from.slice(0, o[k].count);
    const r = Create.levelUp(c, choices, built);
    assert.deepEqual(r.problems, [], `${cls} to ${c.classes.reduce((n, x) => n + x.level, 1)}`);
    c = r.character;
  }
  return c;
}
const differences = (c, built = srd) => {
  const r = Create.rebuild(c, built);
  assert.deepEqual(r.problems, []);
  return Create.compare(c, r.character, built).map((d) => d.text);
};

test("a character made and levelled up rebuilds the same, for every SRD class", () => {
  for (const cls of srd.ref.classes.map((x) => x.name)) {
    const c = climb(Create.character(Create.example(cls, srd, 1), srd), cls, 12);
    assert.equal(c.build.levels.length, 11);
    assert.deepEqual(differences(c), [], cls);
    assert.deepEqual(differences(Create.character(Create.example(cls, srd, 20), srd)), [], `${cls} 20`);
  }
  // Multiclassed at level up, and with rolled hit points.
  const f = climb(Create.character(FIGHTER, srd), "Fighter", 3);
  const r = Create.levelUp(f, { class: "Rogue", skill: ["Stealth"], hp_method: "rolled", hp_roll: 2 }, srd).character;
  assert.deepEqual(differences(r), []);
});

test("hand edits that the rules don't give are listed; play state isn't", () => {
  const c = climb(Create.character(FIGHTER, srd), "Fighter", 4);
  const played = { ...c, current_hp: 1, gp: 999, items: [], spells: [], conditions: ["Prone"], notes: "edited",
    skills: c.skills.map((s) => ({ ...s, expertise: s.skill === "Athletics" })), // Expertise is marked on the sheet
    resources: c.resources.map((r) => ({ ...r, used: r.max })) };
  assert.deepEqual(differences(played), []);
  const edited = {
    ...c, str: c.str + 1, max_hp: c.max_hp + 5, size: "S",
    classes: [{ ...c.classes[0], level: 5 }],
    skills: c.skills.filter((s) => s.skill !== "Survival").concat({ skill: "Arcana", expertise: false }),
    features: [...c.features, { name: "Alert", source: "feat", text: "" }, { name: "A homemade trick", source: "", text: "" }],
    proficiencies: [...c.proficiencies, { kind: "language", name: "Draconic" }],
    resources: c.resources.map((r) => (r.name === "Second Wind" ? { ...r, max: 9 } : r)),
  };
  const found = differences(edited);
  assert.deepEqual(found, [
    "Size: Small on the sheet; the choices give Medium.",
    "Classes: Fighter (Champion) 5 on the sheet; the choices give Fighter (Champion) 4.",
    `Strength: ${c.str + 1} on the sheet; the choices give ${c.str}.`,
    `Maximum HP: ${c.max_hp + 5} on the sheet; the choices give ${c.max_hp}.`,
    "Skills: Arcana on the sheet but not from the choices; Survival from the choices but not on the sheet.",
    "Languages: Draconic on the sheet but not from the choices.",
    "Feats: Alert on the sheet but not from the choices.", // not the homemade feature
    `Second Wind uses: 9 on the sheet; the choices give ${c.resources.find((r) => r.name === "Second Wind").max}.`,
  ]);
  const { features, resources, ...rest } = c;
  assert.deepEqual(differences({ ...rest, features: features.filter((f) => f.name !== "Defense"), resources: resources.filter((r) => r.name !== "Action Surge") }),
    ["Feats: Defense from the choices but not on the sheet.", "Limited uses: Action Surge from the choices but not on the sheet."]);
});

test("choices that can't be rebuilt say why", () => {
  assert.match(Create.rebuild({ name: "By hand" }, srd).problems[0], /no choices kept/);
  const c = Create.character(FIGHTER, srd);
  assert.match(Create.rebuild({ ...c, build: { ...c.build, choices: { ...c.build.choices, class: "Lampwarden" } } }, srd).problems.join("\n"),
    /^the choices it was made with: class: "Lampwarden" isn't a class/m);
  assert.match(Create.rebuild({ ...c, build: { ...c.build, levels: [{ class: "Fighter" }, { class: "Fighter", subclass: "Nothing" }] } }, srd).problems.join("\n"),
    /^level 3: subclass: "Nothing" isn't a Fighter subclass/m);
});

test("species traits' limited uses: made, and as the character levels", () => {
  const { species_skills: _s, species_feat: _f, species_feat_proficiencies: _p, ...fighter } = FIGHTER;
  const uses = (c) => Object.fromEntries(c.resources.map((r) => [r.name, [r.max, r.reset]]));
  const goliath = Create.character({ ...fighter, species: "Goliath", lineage: "Fire Giant Ancestry" }, srd);
  assert.deepEqual(uses(goliath)["Giant Ancestry"], [2, "long"]);
  assert.equal(uses(goliath)["Large Form"], undefined); // from character level 5
  const g5 = climb(goliath, "Fighter", 5);
  assert.deepEqual([uses(g5)["Giant Ancestry"], uses(g5)["Large Form"]], [[3, "long"], [1, "long"]]);
  const up = Create.levelUp(climb(goliath, "Fighter", 4), { class: "Fighter" }, srd);
  assert.match(up.changes.join("\n"), /Giant Ancestry: 2 → 3\nNew use: Large Form \(1, back on a long rest\)/);
  assert.deepEqual(uses(Create.character({ ...fighter, species: "Orc" }, srd)), {
    "Second Wind": [2, "short-one"], "Adrenaline Rush": [2, "short"], "Relentless Endurance": [1, "long"] });
  assert.deepEqual(uses(Create.character({ ...fighter, species: "Dragonborn", lineage: "Red" }, srd))["Breath Weapon"], [2, "long"]);
  assert.deepEqual(differences(g5), []); // and the rebuild agrees
});
