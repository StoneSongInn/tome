"""The Level up dialog on the sheet (web/static/levelup.js)."""

import json
import subprocess

import pytest

from conftest import FAKE_FILES, ROOT, RULES, embed, open_sheet, text

FIGHTER = {
    "name": "Warden of the Road", "class": "Fighter", "background": "Soldier", "species": "Human", "size": "medium",
    "abilities": "standard_array", "str": 15, "dex": 13, "con": 14, "int": 8, "wis": 12, "cha": 10, "plus_2": "str", "plus_1": ["con"],
    "skills": ["Perception", "Survival"], "masteries": ["Greatsword", "Longbow", "Flail"], "languages": ["Dwarvish", "Giant"],
    "class_equipment": "A", "background_equipment": "A", "equipment_picks": ["Playing Cards"], "feats": ["Defense"],
    "species_skills": ["History"], "species_feat": "Skilled", "species_feat_proficiencies": ["Medicine", "Nature", "Cook's Utensils"],
}


@pytest.fixture(scope="session")
def made():
    """Characters to level up: a Fighter 1 and 3, a Wizard 4, a Fighter 20, a Barbarian 19 and 20."""
    script = f"""
      const R = require('./web/static/rules.js'), C = require('./web/static/create.js'), fs = require('fs');
      const built = R.build(R.load([{{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }}]));
      const f = {json.dumps(FIGHTER)};
      process.stdout.write(JSON.stringify({{
        fighter1: C.character(f, built, {{ id: 'lu-f1' }}),
        fighter3: C.character({{ ...f, level: 3, subclass: 'Champion' }}, built, {{ id: 'lu-f3' }}),
        wizard4: C.character(C.example('Wizard', built, 4), built, {{ id: 'lu-w4' }}),
        fighter20: C.character(C.example('Fighter', built, 20), built, {{ id: 'lu-f20' }}),
        barbarian19: C.character(C.example('Barbarian', built, 19), built, {{ id: 'lu-b19' }}),
        barbarian20: C.character(C.example('Barbarian', built, 20), built, {{ id: 'lu-b20' }}),
      }}));
    """
    return json.loads(subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def open_char(page, blank, rules_data, tmp_path, character):
    path = tmp_path / "lu.html"
    path.write_text(embed(embed(blank.read_text(), "character-data", character), "rules-data", rules_data))
    return open_sheet(page, path.as_uri(), ready="document.querySelector('#features-auto details')")


def field(page, label):
    return page.locator(f"#levelup-dialog label.wiz-field:has(> span:text-is('{label}')) select")


def tick(page, legend, name):
    page.locator(f"#levelup-dialog fieldset:has(legend:text('{legend}')) label.wiz-choice:has(b:text-is('{name}')) input").check()


def left(page):
    return text(page, "#levelup-dialog .lu-left") if page.locator("#levelup-dialog .lu-left").count() else ""


def test_fighter_3_to_4_with_an_ability_score_improvement(page, blank, rules_data, tmp_path, made):
    before = made["fighter3"]
    open_char(page, blank, rules_data, tmp_path, before)
    page.click("#btn-level-up")
    page.wait_for_selector("#levelup-dialog[open]")
    assert page.is_checked("#levelup-dialog input[name='lu-class'][value='Fighter']")  # the only class, chosen already
    assert page.is_disabled("#lu-apply")
    assert "feat: Fighter 4 grants a General feat" in left(page)
    field(page, "Feat").select_option("Ability Score Improvement")
    raises = page.locator("#levelup-dialog .lu-raises select")
    raises.nth(0).select_option("str")
    raises.nth(1).select_option("con")
    tick(page, "Weapon Mastery", "Spear")
    assert left(page) == ""
    changes = text(page, "#levelup-dialog .lu-changes")
    assert "Fighter 4 (character level 4)" in changes and "STR 17 → 18, CON 15 → 16" in changes
    page.click("#lu-apply")
    assert page.locator("#levelup-dialog[open]").count() == 0
    assert "Levelled up" in page.inner_text(".toast")
    assert page.evaluate("state.classes") == [{"class": "Fighter", "subclass": "Champion", "level": 4}]
    assert page.evaluate("[state.str, state.con]") == [18, 16]
    assert page.evaluate("state.max_hp") == before["max_hp"] + 12  # 6 + Con 3, and +1 for each earlier level
    assert page.evaluate("saveLabel") == "Level 4 (Fighter 4)"  # the next saved version's label
    assert "Fighter 4" in text(page, "#class-line")
    page.evaluate("undo()")
    assert page.evaluate("state.classes[0].level") == 3 and page.evaluate("state.str") == 17


def test_wizard_4_to_5_gains_level_3_spells(page, blank, rules_data, tmp_path, made):
    open_char(page, blank, rules_data, tmp_path, made["wizard4"])
    page.click("#btn-level-up")
    legend = "New Wizard spells (level 1 to 3)"
    assert page.locator(f"#levelup-dialog legend:text('{legend}')").count() == 1
    count = page.evaluate("Create.levelOptions(state, { ref: REF, offline: OFFLINE }, 'Wizard').spells.count")
    names = page.evaluate("Create.levelOptions(state, { ref: REF, offline: OFFLINE }, 'Wizard').spells.from.filter(n => REF.spells.find(s => s.name === n).level === 3)")
    for name in names[:count]:
        tick(page, legend, name)
    page.locator("#levelup-dialog input[name='lu-hp'][value='rolled']").check()
    page.click("#lu-roll-die")
    roll = int(page.input_value("#lu-roll"))
    assert 1 <= roll <= 6
    page.click("#lu-apply")
    assert page.evaluate("state.classes[0].level") == 5
    assert set(names[:count]) <= set(page.evaluate("state.spells.map(s => s.name)"))
    assert page.evaluate("spellSlots().slots.filter(n => n)") == [4, 3, 2]


def test_multiclassing_into_rogue(page, blank, rules_data, tmp_path, made):
    open_char(page, blank, rules_data, tmp_path, made["fighter1"])
    page.click("#btn-level-up")
    options = page.evaluate("[...document.querySelectorAll('#levelup-dialog select option')].map(o => o.textContent)")
    assert "Rogue (DEX 13)" in options and "Fighter" not in options
    field(page, "Or multiclass into a new class").select_option("Rogue")
    assert "Fighter STR or DEX 13 ✓ · Rogue DEX 13 ✓" in text(page, "#levelup-dialog .wiz-body, #levelup-dialog")
    assert "skill: choose 1 Rogue skill" in left(page)
    tick(page, "Rogue skill", "Stealth")
    page.click("#lu-apply")
    assert page.evaluate("state.classes.map(c => [c.class, c.level])") == [["Fighter", 1], ["Rogue", 1]]
    assert page.evaluate("state.proficiencies.some(p => p.kind === 'tool' && p.name === \"Thieves' Tools\")")
    assert page.evaluate("saveLabel") == "Level 2 (Rogue 1)"


def test_no_level_up_at_level_20_or_without_a_class(page, blank, rules_data, tmp_path, made):
    open_char(page, blank, rules_data, tmp_path, made["fighter20"])
    assert page.is_hidden("#btn-level-up")
    page.evaluate("state.classes = []; renderClassLine()")
    assert page.is_hidden("#btn-level-up")


def test_the_dialog_fits_a_phone(browser, blank, rules_data, tmp_path, made, errors):
    ctx = browser.new_context(viewport={"width": 360, "height": 740}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.add_init_script(FAKE_FILES)  # open_sheet saves to a stand-in file
    page = errors.watch(ctx.new_page())
    open_char(page, blank, rules_data, tmp_path, made["wizard4"])
    page.click("#btn-level-up")
    page.wait_for_selector("#levelup-dialog[open]")
    assert page.evaluate("document.querySelector('#levelup-dialog').scrollWidth <= window.innerWidth")
    ctx.close()


def test_primal_champion_raises_strength_and_constitution(page, blank, rules_data, tmp_path, made):
    before = made["barbarian19"]
    open_char(page, blank, rules_data, tmp_path, before)
    page.click("#btn-level-up")
    page.wait_for_selector("#levelup-dialog[open]")
    hp = page.locator("#levelup-dialog input[name='lu-hp'][value='fixed']")
    if hp.count():
        hp.check()
    assert f"Primal Champion: STR {before['str']} → 25, CON {before['con']} → {before['con'] + 4}" in text(page, "#levelup-dialog .lu-changes")
    page.click("#lu-apply")
    page.wait_for_selector("#levelup-dialog", state="hidden")
    assert [page.evaluate("state.str"), page.evaluate("state.con")] == [25, before["con"] + 4]
    assert not [c for c in page.evaluate("originChecks()") if not c[0] and "is above" in c[1]]


def test_a_made_barbarian_20_has_no_score_warning(page, blank, rules_data, tmp_path, made):
    open_char(page, blank, rules_data, tmp_path, made["barbarian20"])
    assert page.evaluate("[state.str, state.con]") == [25, made["barbarian20"]["con"]]
    assert not [c for c in page.evaluate("originChecks()") if not c[0] and "is above" in c[1]]
    assert any("Primal Champion (Barbarian 20) raises it by 4, to at most 25." in (n or "") for n in page.evaluate("abilityCalc('str').notes"))
    # Above the feature's maximum (without the level 19 Epic Boon, which allows 30), the warning names it.
    page.evaluate("state.features = state.features.filter((f) => refFeats.get(f.name.toLowerCase())?.category !== 'Epic Boon'); state.str = 26")
    assert any(c[1] == "Strength 26 is above 25" and "Primal Champion" in c[2] for c in page.evaluate("originChecks()"))


def test_made_and_levelled_characters_track_their_uses(page, blank, rules_data, tmp_path, made):
    """Creation sets up the uses from features, and levelling up keeps them right (a Human has no species uses)."""
    open_char(page, blank, rules_data, tmp_path, made["fighter1"])
    assert page.evaluate("useChecks().filter((c) => c.status !== 'ok').map((c) => c.name)") == []
    page.click("#btn-level-up")
    page.wait_for_selector("#levelup-dialog[open]")
    assert "New use: Action Surge (1, back on a short rest)" in text(page, "#levelup-dialog .lu-changes")
    page.click("#lu-apply")
    page.wait_for_selector("#levelup-dialog", state="hidden")
    assert page.evaluate("useChecks().filter((c) => c.status !== 'ok').map((c) => c.name)") == []
    assert page.evaluate("state.resources.map((r) => r.name)") == ["Second Wind", "Action Surge"]


def test_a_feat_with_proficiencies_of_your_choice_asks_for_them(page, blank, tmp_path, made):
    """A homebrew General feat that gives two skills or tools of your choice."""
    brew = "\n".join([
        json.dumps({"kind": "source", "title": "T", "license": "MIT"}),
        json.dumps({"kind": "feat", "name": "Well Travelled", "category": "general", "prerequisite": "Level 4+", "proficiency_choices": 2}),
    ]) + "\n"
    script = f"""
      const R = require('./web/static/rules.js'), fs = require('fs');
      process.stdout.write(JSON.stringify(R.load([
        {{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }},
        {{ name: 'brew.jsonl', data: Buffer.from({json.dumps(brew)}) }}])));
    """
    rules = json.loads(subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout)
    open_char(page, blank, rules, tmp_path, made["fighter3"])
    page.click("#btn-level-up")
    page.wait_for_selector("#levelup-dialog[open]")
    field(page, "Feat").select_option("Well Travelled")
    box = page.locator("#levelup-dialog .lu-proficiencies")
    assert "Choose 2 skills or tools: 0 chosen." in box.inner_text()
    assert box.locator("label.wiz-choice:has(b:text-is('Perception'))").count() == 0  # already proficient
    for name in ["Arcana", "Thieves' Tools"]:
        box.locator(f"label.wiz-choice:has(b:text-is(\"{name}\")) input").check()
    tick(page, "Weapon Mastery", page.locator("#levelup-dialog fieldset:has(legend:text('Weapon Mastery')) label.wiz-choice b").first.inner_text())
    assert "Proficiencies from Well Travelled: Arcana, Thieves' Tools" in text(page, "#levelup-dialog .lu-changes")
    page.click("#lu-apply")
    page.wait_for_selector("#levelup-dialog", state="hidden")
    assert page.evaluate("state.skills.some((s) => s.skill === 'Arcana') && state.proficiencies.some((p) => p.name === \"Thieves' Tools\")")
