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
  assert.deepEqual(c.skills.map((s) => s.skill), ["Athletics", "Intimidation", "Perception", "Survival"]);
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
  assert.deepEqual(c.features.slice(1).map((f) => [f.name, f.source]), [["Defense", "feat"]]); // the level 1 Fighting Style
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
    assert.equal(c.spells.filter((s) => !s.prepared).length, l1.cantrips, `${cls.name} cantrips`);
    assert.equal(c.spells.filter((s) => s.prepared).length, l1.prepared, `${cls.name} spells`);
  }
});

test("homebrew: other things, picks from a list, and a species' languages", () => {
  const choices = { ...Create.example("Lampwarden", both), background: "Lamplighter", species: "Mossfolk", lineage: "Riverbank Mossfolk",
    size: "small", plus_2: "wis", plus_1: ["dex"], class_equipment: "A", background_equipment: "A", equipment_picks: ["Patchwork Coat"] };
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
  assert.deepEqual(c.features.map((f) => f.name), ["Savage Attacker", "Defense", "Grappler"]); // not Ability Score Improvement
  const rolled = Create.character({ ...choices, hp_method: "rolled", hp_rolls: [10, 1, 1, 1, 1, 1, 1] }, srd);
  assert.equal(rolled.max_hp, 10 + 10 + 6 * 1 + 8 * 3);

  const wiz = Create.character(Create.example("Wizard", srd, 5), srd);
  assert.equal(wiz.spells.filter((s) => !s.prepared).length, 4);
  assert.equal(wiz.spells.filter((s) => s.prepared).length, 9);
  const levels = wiz.spells.filter((s) => s.prepared).map((s) => srd.ref.spells.find((x) => x.name === s.name).level);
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
