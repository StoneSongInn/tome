"""Limited uses on the Resources page come from the rules data, with the sheet's table as the fallback (#43)."""

import json
import subprocess

import pytest

from conftest import ROOT, RULES, embed, open_sheet, tip


@pytest.fixture
def character():
    """The test Paladin, as a starting point."""
    return json.loads((ROOT / "tests/browser/fixtures/paladin.json").read_text())

HOMEBREW = [
    '{"kind": "source", "title": "Uses test homebrew", "license": "CC0-1.0"}',
    '{"kind": "class", "name": "Brawler", "hit_die": 10}',
    '{"kind": "class_feature", "name": "Grit", "class": "Brawler", "level": 1, "uses": {"1": 2, "5": 4}, "uses_reset": "short", "text": "Shrug it off."}',
]


def load(*files):
    script = f"""
      const R = require('./web/static/rules.js'), fs = require('fs');
      process.stdout.write(JSON.stringify(R.load([
        {{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }},
        ...{json.dumps(list(files))}.map((t, i) => ({{ name: `brew${{i}}.jsonl`, data: Buffer.from(t) }}))])));
    """
    return json.loads(subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def open_char(page, blank, rules, tmp_path, character):
    path = tmp_path / "uses.html"
    path.write_text(embed(embed(blank.read_text(), "character-data", character), "rules-data", rules))
    open_sheet(page, path.as_uri())


def test_every_srd_class_keeps_its_uses(page, blank, rules_data, tmp_path, character):
    """The data gives the same uses the sheet's own table did, for every class at every level."""
    open_char(page, blank, rules_data, tmp_path, character)
    diffs = page.evaluate("""() => {
      const out = [];
      const all = OFFLINE.class_features;
      const strip = (fs) => fs.map((f) => ({ ...f, uses_reset: null }));
      for (const c of REF.classes) for (let level = 1; level <= 20; level++) {
        state.classes = [{ class: c.name, subclass: '', level }];
        state.cha = state.wis = 16;
        const run = (fs) => { OFFLINE.class_features = fs; loadClassFeatures(); return JSON.stringify(expectedUses().map((e) => [e.name, e.max, e.reset, e.note, e.special]).sort()); };
        const data = run(all), table = run(strip(all));
        if (data !== table) out.push(`${c.name} ${level}: ${data} vs ${table}`);
      }
      OFFLINE.class_features = all;
      return out;
    }""")
    assert diffs == [], diffs[0]


def test_a_homebrew_feature_brings_its_own_uses(page, blank, tmp_path, character):
    brawler = {**character, "classes": [{"class": "Brawler", "subclass": "", "level": 5}], "resources": []}
    open_char(page, blank, load("\n".join(HOMEBREW) + "\n"), tmp_path, brawler)
    uses = page.evaluate("expectedUses()")
    grit = next(u for u in uses if u["name"] == "Grit")
    assert [grit["max"], grit["reset"], grit["from"]] == [4, "short", "Brawler 5"]
    page.goto(page.url.split("#")[0] + "#resources")
    assert "From the rules data: 4 at level 5." in tip(page, "#use-checks .use-check:has-text('Grit') .uc-rule")


def test_without_uses_in_the_data_the_table_is_used(page, blank, tmp_path, character):
    """A feature record without uses (older or homebrew data) falls back to the sheet's table."""
    fighter = {**character, "classes": [{"class": "Fighter", "subclass": "", "level": 4}], "resources": []}
    open_char(page, blank, load("\n".join(HOMEBREW) + "\n"), tmp_path, fighter)
    page.evaluate("OFFLINE.class_features = OFFLINE.class_features.map((f) => f.name === 'Second Wind' ? { ...f, uses_reset: null } : f); loadClassFeatures()")
    wind = next(u for u in page.evaluate("expectedUses()") if u["name"] == "Second Wind")
    assert wind["max"] == 3 and "built into the sheet" in wind["basis"]
    surge = next(u for u in page.evaluate("expectedUses()") if u["name"] == "Action Surge")
    assert surge["basis"].startswith("From the rules data")


def test_species_traits_uses_come_from_the_data(page, blank, rules_data, tmp_path, character):
    goliath = {**character, "species": "Goliath", "lineage": "Fire Giant Ancestry", "classes": [{"class": "Paladin", "subclass": "", "level": 5}], "resources": []}
    open_char(page, blank, rules_data, tmp_path, goliath)
    uses = {u["name"]: u for u in page.evaluate("expectedUses()")}
    assert [uses["Giant Ancestry"]["max"], uses["Giant Ancestry"]["reset"], uses["Giant Ancestry"]["from"]] == [3, "long", "Goliath"]
    assert [uses["Large Form"]["max"], uses["Large Form"]["reset"]] == [1, "long"]
    page.goto(page.url.split("#")[0] + "#resources")
    assert "From the rules data: your proficiency bonus." in tip(page, "#use-checks .use-check:has-text('Giant Ancestry') .uc-rule")
    # Below character level 5, no Large Form.
    page.evaluate("state.classes[0].level = 4")
    assert "Large Form" not in [u["name"] for u in page.evaluate("expectedUses()")]


def test_a_homebrew_species_trait_and_the_table_fallback(page, blank, tmp_path, character):
    brew = HOMEBREW + [
        '{"kind": "species", "name": "Hexer", "size": "medium", "speed": 30, "text": "Hex Sight. You see through illusions."}',
        '{"kind": "species_trait", "name": "Hex Sight", "species": "Hexer", "uses_ability": "wis", "uses_reset": "short"}',
    ]
    rules = load("\n".join(brew) + "\n")
    open_char(page, blank, rules, tmp_path, {**character, "species": "Hexer", "lineage": "", "wis": 16, "resources": []})
    hex_sight = next(u for u in page.evaluate("expectedUses()") if u["name"] == "Hex Sight")
    assert [hex_sight["max"], hex_sight["reset"], hex_sight["from"]] == [3, "short", "Hexer"]
    # A Dragonborn in data without species_trait records: the sheet's table.
    dragon = {**character, "species": "Dragonborn", "lineage": "Red", "resources": []}
    open_char(page, blank, {**rules, "records": [r for r in rules["records"] if r["kind"] != "species_trait"]}, tmp_path, dragon)
    page.wait_for_function("allFeatures().some((f) => f.name === 'Breath Weapon')")
    breath = next(u for u in page.evaluate("expectedUses()") if u["name"] == "Breath Weapon")
    assert "built into the sheet" in breath["basis"]
