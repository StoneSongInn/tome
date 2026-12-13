"""The Check against choices dialog on the sheet (web/static/levelup.js)."""

import json
import subprocess

import pytest

from conftest import ROOT, RULES, embed, open_sheet, text

FIGHTER = {
    "name": "Warden of the Road", "class": "Fighter", "background": "Soldier", "species": "Human", "size": "medium",
    "abilities": "standard_array", "str": 15, "dex": 13, "con": 14, "int": 8, "wis": 12, "cha": 10, "plus_2": "str", "plus_1": ["con"],
    "skills": ["Perception", "Survival"], "masteries": ["Greatsword", "Longbow", "Flail"], "languages": ["Dwarvish", "Giant"],
    "class_equipment": "A", "background_equipment": "A", "equipment_picks": ["Playing Cards"], "feats": ["Defense"],
    "species_skills": ["History"], "species_feat": "Skilled", "species_feat_proficiencies": ["Medicine", "Nature", "Cook's Utensils"],
}


@pytest.fixture(scope="session")
def made():
    """A Fighter made at level 1 and levelled up to 3, as the Level up dialog would."""
    script = f"""
      const R = require('./web/static/rules.js'), C = require('./web/static/create.js'), fs = require('fs');
      const built = R.build(R.load([{{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }}]));
      let c = C.character({json.dumps(FIGHTER)}, built, {{ id: 'cc-f3' }});
      c = C.levelUp(c, {{ class: 'Fighter' }}, built).character;
      c = C.levelUp(c, {{ class: 'Fighter', subclass: 'Champion', hp_method: 'rolled', hp_roll: 9 }}, built).character;
      process.stdout.write(JSON.stringify(c));
    """
    return json.loads(subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def open_char(page, blank, rules_data, tmp_path, character):
    path = tmp_path / "cc.html"
    path.write_text(embed(embed(blank.read_text(), "character-data", character), "rules-data", rules_data))
    return open_sheet(page, path.as_uri(), ready="document.querySelector('#features-auto details')")


def check(page):
    page.click("#btn-check-choices")
    page.wait_for_selector("#check-dialog[open]")
    return text(page, "#check-dialog .check-body")


def test_a_character_as_its_choices_made_it_matches(page, blank, rules_data, tmp_path, made):
    open_char(page, blank, rules_data, tmp_path, made)
    body = check(page)
    assert "✓ Matches its choices." in body
    assert "Made from its choices, then 2 levels with Level up." in body


def test_hand_edits_are_listed(page, blank, rules_data, tmp_path, made):
    open_char(page, blank, rules_data, tmp_path, made)
    page.evaluate("state.str = 19; state.skills = state.skills.filter(s => s.skill !== 'Survival'); state.current_hp = 3; state.gp = 500")
    body = check(page)
    assert "2 differences from what the choices give:" in body
    items = page.evaluate("[...document.querySelectorAll('#check-dialog li')].map(li => li.textContent)")
    assert items == ["Strength: 19 on the sheet; the choices give 17.", "Skills: Survival from the choices but not on the sheet."]
    assert "A difference isn't always wrong" in body
    page.keyboard.press("Escape")
    assert page.locator("#check-dialog[open]").count() == 0


def test_choices_that_no_longer_pass(page, blank, rules_data, tmp_path, made):
    broken = {**made, "build": {**made["build"], "choices": {**made["build"]["choices"], "species": "Lampwarden"}}}
    open_char(page, blank, rules_data, tmp_path, broken)
    body = check(page)
    assert "The choices no longer pass the rules data on this sheet" in body
    assert 'the choices it was made with: species: "Lampwarden" isn\'t a species' in body


def test_a_sheet_without_choices_says_why(page, blank, rules_data, tmp_path, made):
    by_hand = {k: v for k, v in made.items() if k != "build"}
    open_char(page, blank, rules_data, tmp_path, by_hand)
    assert "This character has no choices kept" in check(page)
