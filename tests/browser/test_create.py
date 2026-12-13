"""Characters made from choices (web/static/create.js) open on the sheet as
finished level 1 characters: no warnings, and the numbers the rules give."""

import json
import subprocess

import pytest

from conftest import ROOT, RULES, embed, open_sheet, text

CLASSES = ["Barbarian", "Bard", "Cleric", "Druid", "Fighter", "Monk", "Paladin", "Ranger", "Rogue", "Sorcerer", "Warlock", "Wizard"]


@pytest.fixture(scope="session")
def made():
    """Create.example's choices for every SRD class, made into characters."""
    script = f"""
      const R = require('./web/static/rules.js'), C = require('./web/static/create.js'), fs = require('fs');
      const built = R.build(R.load([{{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }}]));
      const out = {{}};
      for (const cls of {json.dumps(CLASSES)}) out[cls] = C.character(C.example(cls, built), built, {{ id: 'made-' + cls }});
      process.stdout.write(JSON.stringify(out));
    """
    return json.loads(subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def open_made(page, blank, rules_data, tmp_path, character):
    path = tmp_path / "made.html"
    path.write_text(embed(embed(blank.read_text(), "character-data", character), "rules-data", rules_data))
    return open_sheet(page, path.as_uri(), ready="document.querySelector('#features-auto details')")


@pytest.mark.parametrize("cls", CLASSES)
def test_a_made_character_opens_without_warnings(page, blank, rules_data, tmp_path, made, cls):
    character = made[cls]
    open_made(page, blank, rules_data, tmp_path, character)
    assert cls in text(page, "#class-line")
    # No armor problems, no ability score origin problems, no spell counts over.
    # (Heavy armor's Stealth disadvantage is information, not a problem.)
    assert page.evaluate("armorStatus().unproficient || !!armorStatus().slowed") is False, text(page, "#armor-warnings")
    page.goto(page.url.split("#")[0] + "#abilities")
    assert page.locator("li.ok:visible").count() > 0  # the score origins were checked...
    assert page.locator(".warn-line:visible").count() == 0, page.locator(".warn-line").all_inner_texts()  # ...and passed
    page.goto(page.url.split("#")[0] + "#spells")
    assert page.locator(".caster .over").count() == 0
    # Every item is one the sheet knows (or the one thing that isn't an item).
    assert page.evaluate("state.items.filter(it => !refItems.get(lc(it.name))).map(it => it.name)") in ([], ["Spellbook"])


def test_a_made_fighter_has_the_numbers_of_the_rules(page, blank, rules_data, tmp_path, made):
    fighter = made["Fighter"]
    open_made(page, blank, rules_data, tmp_path, fighter)
    # Chain Mail, 16 AC; d10 + Con modifier hit points; proficient Strength save.
    assert page.evaluate("computeAC().ac") == 16
    con = fighter["con"]
    assert page.evaluate("state.max_hp") == 10 + (con - 10) // 2
    assert "str" in page.evaluate("state.saves")
    names = page.evaluate("attackRows().map(a => a.name)")
    assert "Greatsword" in names
