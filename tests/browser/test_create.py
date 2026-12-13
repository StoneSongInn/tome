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


def test_a_generated_sheet_file_opens_from_the_start_screen(page, blank, made):
    """A sheet written by SheetFile.page (as the wizard and make-sheet.js write them) opens like a saved one."""
    script = f"""
      const S = require('./web/static/sheetfile.js'), R = require('./web/static/rules.js'), fs = require('fs');
      const c = {json.dumps(made["Cleric"])};
      const rules = R.load([{{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }}]);
      process.stdout.write(S.page(fs.readFileSync({json.dumps(str(blank))}, 'utf8'), {{ character: c, rules, history: S.created(c) }}));
    """
    sheet = subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout
    page.goto(blank.as_uri())
    page.evaluate("([t, n]) => { window.__openText = t; window.__openName = n; }", [sheet, "example-cleric.html"])
    page.click("#start-open")
    page.wait_for_selector(".layout:not([hidden])")
    assert page.evaluate("state.name") == "Example Cleric"
    assert page.evaluate("RULES.sources[0].title") == "SRD 5.2.1"
    page.click("#btn-history")
    page.wait_for_selector("#history-dialog .history-row")
    assert "Created" in text(page, "#history-dialog .history-row >> nth=0")


def test_a_sheet_from_make_sheet_opens(page, blank, tmp_path):
    """scripts/make-sheet.js: choices in, a sheet out that opens as a finished character."""
    choices = subprocess.run(["node", "scripts/make-sheet.js", "--example", "Rogue", "--rules", str(RULES)],
                             cwd=ROOT, check=True, capture_output=True, text=True).stdout
    (tmp_path / "rogue.json").write_text(choices.replace("Example Rogue", "Quiet Step"))
    subprocess.run(["node", "scripts/make-sheet.js", str(tmp_path / "rogue.json"), "--rules", str(RULES), "-o", str(tmp_path),
                    "--template", str(blank)], cwd=ROOT, check=True, capture_output=True)
    open_sheet(page, (tmp_path / "quiet-step.html").as_uri(), ready="document.querySelector('#features-auto details')")
    assert page.evaluate("state.name") == "Quiet Step"
    assert "Rogue 1" in text(page, "#class-line")
    assert {"Dagger", "Shortsword", "Shortbow"} <= set(page.evaluate("attackRows().map(a => a.name)"))
