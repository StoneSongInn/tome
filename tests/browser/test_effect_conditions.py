"""What stops an effect (sheet.js STOPS_WHEN): Rage in Heavy armor, Sacred Weapon without a melee weapon, Mage Armor over armor."""

import pytest

WEAR = """(names) => {
  for (const it of state.items) it.equipped = false;
  for (const n of names) {
    let it = state.items.find((i) => i.name === n);
    if (!it) { it = { name: n, qty: 1, weight: 0, notes: '' }; state.items.push(it); }
    it.equipped = true;
  }
  recompute();
}"""


def reasons(page, name, on):
    """Why an effect should be off (on) or can't start (not on), by its name."""
    fn = "shouldBeOff(e)" if on else "cantStart(e, effectInfo(e))"
    return page.evaluate(f"(name) => {{ const e = EFFECTS.find((x) => x.name === name); return {fn}; }}", name)


@pytest.mark.parametrize("effect,stopper,fine,off,start", [
    ("Rage", ["Plate Armor"], ["Chain Shirt"], "you're wearing Heavy armor", "not in Heavy armor"),
    ("Sacred Weapon", ["Shield"], ["Longsword"], "no melee weapon is equipped", "needs a melee weapon in hand"),
    ("Mage Armor", ["Leather Armor"], [], "you're wearing armor", "only works without armor (on you; cast it from the Spells page for someone else)"),
])
def test_what_stops_an_effect(sheet, page, effect, stopper, fine, off, start):
    sheet("combat")
    page.evaluate(WEAR, stopper)
    assert start in reasons(page, effect, on=False)
    assert off in reasons(page, effect, on=True)
    page.evaluate(WEAR, fine)
    assert start not in reasons(page, effect, on=False)
    assert off not in reasons(page, effect, on=True)


def test_mage_armor_on_someone_else_isnt_stopped_by_your_armor(sheet, page):
    sheet("combat")
    page.evaluate(WEAR, ["Leather Armor"])
    page.evaluate("state.effects = [{ name: 'Mage Armor', target: 'other' }]; recompute()")
    assert "you're wearing armor" not in reasons(page, "Mage Armor", on=True)


def test_incapacitated_ends_rage_and_dodge(sheet, page):
    sheet("combat")
    page.evaluate("state.effects = [{ name: 'Dodge' }]; recompute()")
    page.evaluate("toggleCondition('Stunned')")
    assert page.evaluate("state.effects.map((e) => e.name)") == []
    assert "Dodge ended: Stunned means Incapacitated, which breaks concentration and ends Rage and Dodge." in page.inner_text(".toast")
