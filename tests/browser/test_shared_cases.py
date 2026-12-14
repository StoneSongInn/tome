"""The numbers on the sheet, against the test cases scribe also runs.

tests/data/characters-srd52.json is stonesong-sdk's
spec/conformance/characters/srd52.json, and its spec/characters.md says what
each number is. Don't edit the copy: change the case there, and copy it.
"""

import json
import re

import pytest

from conftest import ROOT

CASES = json.loads((ROOT / "tests" / "data" / "characters-srd52.json").read_text())["cases"]

# The case's character as Tome keeps one, over the test character.
SET = """(c) => {
  Object.assign(state, c.abilities, {
    classes: c.classes.map((k) => ({ ...k, subclass: shortName(k) })), saves: c.saves || [], exhaustion: 0, effects: [], conditions: [],
    skills: Object.entries(c.skills || {}).map(([skill, n]) => ({ skill: skillName(skill), expertise: n === 2 })),
    proficiencies: [...(c.armor_training || []).map((name) => ({ kind: "armor", name })),
      ...(c.weapon_proficiencies || []).map((name) => ({ kind: "weapon", name }))],
    items: (c.equipped || []).map((name) => ({ name, quantity: 1, equipped: true })),
    ac_bonus: c.armor_class_bonus || 0, initiative_bonus: c.initiative_bonus || 0,
    spell_slots: { ...c.spell_slots_used, 0: c.pact_slots_used || 0 }, hit_dice_used: c.hit_dice_used || {},
  });
  loadClassFeatures();
  recompute();
  // Tome keeps "Draconic" for Draconic Sorcery.
  function shortName(k) { return refClasses.get(k.class.toLowerCase()).subclasses.find((s) => s.name === k.subclass)?.short_name || ""; }
  function skillName(id) { return refSkills.find((s) => s.name.toLowerCase().replaceAll(" ", "_") === id).name; }
}"""

NUMBERS = """() => {
  const each = (get) => Object.fromEntries(ABILITIES.map((a) => [a, get(a)]));
  const { slots, pact } = spellSlots();
  const used = (n, total) => Math.min(total, state.spell_slots[n] || 0);
  return {
    level: state.classes.reduce((n, c) => n + c.level, 0),
    proficiency_bonus: profBonus(), ability_modifiers: each(abilityMod), saves: each(saveBonus),
    skills: Object.fromEntries(refSkills.map((s) => [s.name.toLowerCase().replaceAll(" ", "_"), skillBonus(s.name, s.ability)])),
    initiative: initiative(), passive_perception: passiveScore("Perception", "wis"), armor_class: computeAC().ac,
    hit_dice: hitDicePools().map((p) => ({ die: p.die, total: p.total, left: p.total - Math.min(p.total, p.used) })),
    spell_slots: Object.fromEntries(slots.map((total, i) => [i + 1, { total, used: used(i + 1, total) }]).filter(([, s]) => s.total)),
    pact_slots: pact ? { level: pact.level, total: pact.count, used: used(0, pact.count) } : null,
    spellcasting: casters().map((c) => ({ class: c.class, ability: c.ability,
      save_dc: 8 + profBonus() + abilityMod(c.ability), attack_bonus: profBonus() + abilityMod(c.ability) })),
    attacks: attackRows().map((a) => ({ name: a.ref?.name || a.name, tag: a.tag, hit: a.hit, dmg: a.dmg })),
  };
}"""


def attack(row):
    """An attack row as the cases write it."""
    m = re.fullmatch(r"(\S+) (\w+)(?: \((\S+) two-handed\))?", row["dmg"])
    assert m, row
    damage = m[1]
    if "d" not in damage:  # "1+2"
        damage = str(sum(int(n) for n in re.findall(r"[+-]?\d+", damage)))
    unarmed = row["name"] == "Unarmed strike"
    return {"name": "Unarmed Strike" if unarmed else row["name"], "mode": "melee" if unarmed else row["tag"],
            "attack_bonus": row["hit"], "damage": damage, "damage_type": m[2], "two_handed_damage": m[3]}


@pytest.mark.parametrize("case", CASES, ids=[c["name"] for c in CASES])
def test_shared_case(page, sheet, case):
    sheet()
    page.evaluate(SET, case["character"])
    got = page.evaluate(NUMBERS)
    got["attacks"] = [attack(a) for a in got["attacks"]]
    assert got == case["result"]
