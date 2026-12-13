"""Pact slots on the sheet come from the rules data, or the SRD table without it (#31)."""

import json
import subprocess

import pytest

from conftest import ROOT, RULES, embed, open_sheet, tip

HEXER = [
    '{"kind": "source", "title": "Pact test homebrew", "license": "CC0-1.0"}',
    '{"kind": "class", "name": "Hexer", "hit_die": 8, "spellcasting_ability": "cha", "caster_progression": "pact"}',
]
HEXER_SLOTS = [
    '{"kind": "class_level", "class": "Hexer", "level": 1, "slots_1": 3}',
    '{"kind": "class_level", "class": "Hexer", "level": 4, "slots_1": 0, "slots_3": 3}',
]


def data(extra):
    """The SRD data and a homebrew file, loaded as the sheet keeps them."""
    script = f"""
      const R = require('./web/static/rules.js'), fs = require('fs');
      process.stdout.write(JSON.stringify(R.load([
        {{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }},
        {{ name: 'hexer.jsonl', data: Buffer.from({json.dumps(chr(10).join(extra) + chr(10))}) }}])));
    """
    return json.loads(subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


@pytest.fixture(scope="session")
def warlock11():
    script = f"""
      const R = require('./web/static/rules.js'), C = require('./web/static/create.js'), fs = require('fs');
      const built = R.build(R.load([{{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }}]));
      process.stdout.write(JSON.stringify(C.character(C.example('Warlock', built, 11), built, {{ id: 'pact-w11' }})));
    """
    return json.loads(subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def open_char(page, blank, rules, tmp_path, character):
    path = tmp_path / "pact.html"
    path.write_text(embed(embed(blank.read_text(), "character-data", character), "rules-data", rules))
    open_sheet(page, path.as_uri(), ready="document.querySelector('#features-auto details')")


def pact(page):
    return page.evaluate("spellSlots().pact")


def test_a_warlock_11_has_three_5th_level_slots_from_the_data(page, blank, rules_data, tmp_path, warlock11):
    open_char(page, blank, rules_data, tmp_path, warlock11)
    p = pact(page)
    assert [p["count"], p["level"], p["fromData"]] == [3, 5, True]
    page.goto(page.url.split("#")[0] + "#spells")
    slot = page.locator("#slots .slot", has_text="Pact")
    assert "5th level" in slot.inner_text()
    assert "From the Warlock rows of the rules data." in tip(page, "#slots .slot:has-text('Pact')")


def test_a_homebrew_pact_caster_uses_its_own_slots(page, blank, tmp_path, warlock11):
    hexer = {**warlock11, "classes": [{"class": "Hexer", "subclass": "", "level": 4}]}
    open_char(page, blank, data(HEXER + HEXER_SLOTS), tmp_path, hexer)
    p = pact(page)
    assert [p["count"], p["level"], p["fromData"]] == [3, 3, True]


def test_without_slots_in_the_data_the_srd_table_is_used(page, blank, tmp_path, warlock11):
    hexer = {**warlock11, "classes": [{"class": "Hexer", "subclass": "", "level": 4}]}
    open_char(page, blank, data(HEXER), tmp_path, hexer)
    p = pact(page)
    assert [p["count"], p["level"], p["fromData"]] == [2, 2, False]
    page.goto(page.url.split("#")[0] + "#spells")
    assert "so these follow the SRD Warlock" in tip(page, "#slots .slot:has-text('Pact')")
