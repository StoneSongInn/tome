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
