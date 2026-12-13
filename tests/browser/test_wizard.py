"""The character creation wizard on the start screen (web/static/wizard.js)."""

import pytest

from conftest import RULES, page_data, settled, text


@pytest.fixture
def wizard(page, blank):
    """The start screen with the SRD test data chosen, and the wizard open."""
    page.goto(blank.as_uri())
    page.set_input_files("#start-rules", str(RULES))
    page.wait_for_selector("#start-rules-status .rules-sources")
    page.fill("#start-name", "Warden of the Road")
    page.click("#start-wizard")
    page.wait_for_selector("#wizard")
    return page


def heading(page):
    return text(page, "#wiz-heading")


def nxt(page):
    page.click("#wiz-next")


def tick(page, name):
    page.locator(f"#wizard label.wiz-choice:has(b:text-is('{name}')) input").check()


def field(page, label):
    return page.locator(f"#wizard label.wiz-field:has(> span:text-is('{label}')) select")


def test_make_a_fighter_step_by_step(wizard, page):
    assert heading(page) == "Class"
    tick(page, "Fighter")
    nxt(page)

    assert heading(page) == "Origin"
    field(page, "Background").select_option("Soldier")
    assert "origin feat Savage Attacker" in text(page, ".wiz-info")
    field(page, "Species").select_option("Human")
    field(page, "Size").select_option("medium")
    page.locator("#wiz-species-traits label.wiz-choice:has(b:text-is('History')) input").check()  # Skillful
    field(page, "Origin feat").select_option("Skilled")  # Versatile
    for name in ["Medicine", "Nature", "Cook's Utensils"]:  # Skilled's three
        page.locator(f"#wiz-species-traits .wiz-prof-picks label.wiz-choice:has(b:text-is(\"{name}\")) input").check()
    tick(page, "Dwarvish")
    tick(page, "Giant")
    nxt(page)

    assert heading(page) == "Ability scores"
    for ability, score in zip(["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"], [15, 13, 14, 8, 12, 10], strict=True):
        page.select_option(f"#wizard select[aria-label='{ability}']", str(score))
    field(page, "+2").select_option("str")
    field(page, "+1").select_option("con")
    assert "17 (+3)" in text(page, ".wiz-scores")
    nxt(page)

    assert heading(page) == "Feats and hit points"  # a level 1 Fighter has a Fighting Style feat
    field(page, "Fighter level 1: Fighting Style feat").select_option("Great Weapon Fighting")
    assert "Hit points" not in text(page, ".wiz-body")  # nothing to choose at level 1
    nxt(page)

    assert heading(page) == "Skills"
    assert "From Soldier: Athletics, Intimidation" in text(page, ".wiz-body")
    tick(page, "Perception")
    tick(page, "Survival")
    for weapon in ["Greatsword", "Flail", "Longbow"]:
        tick(page, weapon)
    nxt(page)

    assert heading(page) == "Equipment"
    page.locator("input[name='wiz-class_equipment'][value='A']").check()
    page.locator("input[name='wiz-background_equipment'][value='A']").check()
    field(page, "the one chosen for the tool proficiency").select_option("Playing Cards")
    nxt(page)

    assert heading(page) == "Details"  # no Spells step for a Fighter
    assert page.input_value("#wiz-name") == "Warden of the Road"
    nxt(page)

    assert heading(page) == "Review"
    summary = dict(page.evaluate("[...document.querySelectorAll('.wiz-summary tr')].map(r => [r.cells[0].textContent, r.cells[1].textContent])"))
    assert summary["Character"] == "Warden of the Road: Human Fighter 1, Soldier"
    assert summary["Hit points"] == "12"
    assert summary["Feats"] == "Great Weapon Fighting"
    assert summary["Origin feat"] == "Savage Attacker, Skilled"
    assert "History" in summary["Skills"]
    assert "Medicine" in summary["Skills"] and "Cook's Utensils" in summary["Tools"]
    assert "Arrow ×20" in summary["Equipment"]
    page.click("#wiz-create-save")
    page.wait_for_selector(".layout:not([hidden])")
    settled(page)
    saved = page.evaluate("window.__saves")[-1]
    assert saved["name"] == "warden-of-the-road.html"
    char = page_data(saved["text"], "character-data")
    assert char["classes"] == [{"class": "Fighter", "subclass": "", "level": 1}] and char["str"] == 17 and char["max_hp"] == 12
    assert page_data(saved["text"], "history-data")["versions"][-1]["label"] == "Created"
    assert page.evaluate("computeAC().ac") == 16
    assert "Fighter 1" in text(page, "#class-line")
    # The sheet keeps the choices, and level up adds its own.
    assert char["build"]["choices"]["class"] == "Fighter" and char["build"]["choices"]["feats"] == ["Great Weapon Fighting"]
    assert "name" not in char["build"]["choices"] and char["build"]["levels"] == []
    page.click("#btn-level-up")
    page.click("#lu-apply")
    page.click("#btn-save")
    settled(page)
    char = page_data(page.evaluate("window.__saves")[-1]["text"], "character-data")
    assert char["classes"][0]["level"] == 2 and char["build"]["levels"] == [{"class": "Fighter"}]


def test_make_a_caster_with_rolled_scores_and_spells(wizard, page):
    tick(page, "Wizard")
    nxt(page)
    field(page, "Background").select_option("Sage")
    field(page, "Species").select_option("Dwarf")
    tick(page, "Elvish")
    tick(page, "Gnomish")
    nxt(page)
    page.locator("input[name='wiz-method'][value='rolled']").check()
    page.click("#wiz-roll")
    assert "Rolled" in page.inner_text(".toast")
    for ability, score in zip(["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"], [8, 14, 13, 15, 12, 10], strict=True):
        page.fill(f"#wizard input[aria-label='{ability}']", str(score))
        page.dispatch_event(f"#wizard input[aria-label='{ability}']", "change")
    page.locator("input[name='wiz-plus'][value='three']").check()
    nxt(page)
    tick(page, "Investigation")
    tick(page, "Medicine")
    nxt(page)
    page.locator("input[name='wiz-class_equipment'][value='B']").check()
    page.locator("input[name='wiz-background_equipment'][value='B']").check()
    nxt(page)
    assert heading(page) == "Spells"
    assert "Choose 3 cantrips: 0 chosen." in text(page, ".wiz-body")
    own = page.locator("#wizard fieldset:not(#wiz-feat-spells)")
    for name in ["Fire Bolt", "Light", "Mage Hand", "Magic Missile", "Shield", "Sleep", "Detect Magic"]:
        own.locator(f"label.wiz-choice:has(b:text-is('{name}')) input").check()
    # The Sage's origin feat: Magic Initiate (Wizard), its list already chosen.
    feat = page.locator("#wiz-feat-spells")
    assert "Magic Initiate (Wizard) (your origin feat)" in feat.locator("legend").inner_text()
    assert feat.locator("label.wiz-field:has(> span:text-is('Spell list'))").count() == 0
    feat.locator("label.wiz-field:has(> span:text-is('Spellcasting ability')) select").select_option("int")
    for name in ["Minor Illusion", "Ray of Frost", "Feather Fall"]:
        feat.locator(f"label.wiz-choice:has(b:text-is('{name}')) input").check()
    nxt(page)
    nxt(page)
    assert heading(page) == "Review"
    page.click("#wiz-create")
    page.wait_for_selector(".layout:not([hidden])")
    assert page.evaluate("state.gp") == 55 + 50
    assert sorted(page.evaluate("state.spells.filter(s => s.class === 'Wizard').map(s => s.name)")) == [
        "Detect Magic", "Fire Bolt", "Light", "Mage Hand", "Magic Missile", "Shield", "Sleep"]
    assert sorted(page.evaluate("state.spells.filter(s => s.class === 'Magic Initiate (Wizard)').map(s => s.name)")) == ["Feather Fall", "Minor Illusion", "Ray of Frost"]
    assert page.evaluate("state.features[0].spell_ability") == "int"
    assert page.evaluate("state.int") == 16
    assert page.evaluate("dirty") is True  # made, not saved yet
    # The feat's block on the Spells page.
    page.goto(page.url.split("#")[0] + "#spells")
    assert "2/2" in text(page, "#spellcasting .feat-caster") and "1/1" in text(page, "#spellcasting .feat-caster")


def test_a_fighter_with_an_origin_feat_that_grants_spells(wizard, page):
    tick(page, "Fighter")
    nxt(page)
    field(page, "Background").select_option("Acolyte")
    assert "Spells" in text(page, ".wiz-steps")  # not a caster, but Magic Initiate (Cleric) grants spells
    page.click("#wizard .wiz-steps button:text('Spells')")
    feat = page.locator("#wiz-feat-spells")
    assert "Magic Initiate (Cleric)" in feat.inner_text()
    feat.locator("label.wiz-choice:has(b:text-is('Guidance')) input").check()
    page.click("#wizard .wiz-steps button:text('Origin')")
    field(page, "Background").select_option("Soldier")
    assert "feat cantrips" in page.inner_text(".toast")
    assert "Spells" not in text(page, ".wiz-steps")


def test_a_multiclass_character_above_level_1(wizard, page):
    tick(page, "Fighter")
    field(page, "Fighter level").select_option("3")
    field(page, "Fighter Subclass").select_option("Champion")
    field(page, "Second class").select_option("Rogue")
    field(page, "Rogue level").select_option("2")
    assert "Character level 5." in text(page, ".wiz-body")
    nxt(page)
    field(page, "Background").select_option("Soldier")
    field(page, "Species").select_option("Human")
    field(page, "Size").select_option("medium")
    page.locator("#wiz-species-traits label.wiz-choice:has(b:text-is('History')) input").check()  # Skillful
    field(page, "Origin feat").select_option("Skilled")  # Versatile
    for name in ["Medicine", "Nature", "Cook's Utensils"]:  # Skilled's three
        page.locator(f"#wiz-species-traits .wiz-prof-picks label.wiz-choice:has(b:text-is(\"{name}\")) input").check()
    tick(page, "Dwarvish")
    tick(page, "Giant")
    nxt(page)
    for ability, score in zip(["Strength", "Dexterity", "Constitution", "Intelligence", "Wisdom", "Charisma"], [15, 13, 14, 8, 12, 10], strict=True):
        page.select_option(f"#wizard select[aria-label='{ability}']", str(score))
    field(page, "+2").select_option("str")
    field(page, "+1").select_option("con")
    nxt(page)
    assert heading(page) == "Feats and hit points"
    field(page, "Fighter level 1: Fighting Style feat").select_option("Defense")
    assert "(d10, d10, d8, d8)" in text(page, ".wiz-body")
    page.locator("input[name='wiz-hp'][value='rolled']").check()
    page.click("#wiz-roll-hp")
    rolls = page.evaluate("[...document.querySelectorAll('#wizard .wiz-grid input')].map(i => Number(i.value))")
    assert len(rolls) == 4 and all(1 <= r <= 10 for r in rolls)
    page.locator("input[name='wiz-hp'][value='fixed']").check()
    nxt(page)
    assert heading(page) == "Skills"
    def tick_in(legend, name):
        page.locator(f"#wizard fieldset:has(legend:text('{legend}')) label.wiz-choice:has(b:text-is('{name}')) input").check()

    for name in ["Perception", "Survival"]:
        tick_in("Fighter skills", name)
    tick_in("Rogue skill", "Stealth")
    for name in ["Greatsword", "Flail", "Longbow"]:  # 3 at Fighter 3: the most either class gives
        tick_in("Weapon Mastery", name)
    nxt(page)
    page.locator("input[name='wiz-class_equipment'][value='A']").check()
    page.locator("input[name='wiz-background_equipment'][value='A']").check()
    field(page, "the one chosen for the tool proficiency").select_option("Playing Cards")
    page.click("#wizard .wiz-steps button:text('Review')")
    assert page.locator(".wiz-problems").count() == 0, text(page, ".wiz-problems")
    summary = dict(page.evaluate("[...document.querySelectorAll('.wiz-summary tr')].map(r => [r.cells[0].textContent, r.cells[1].textContent])"))
    assert summary["Character"] == "Warden of the Road: Human Fighter (Champion) 3 / Rogue 2, Soldier"
    assert summary["Hit points"] == str(12 + 8 + 8 + 7 + 7)  # d10 + Con 2, then fixed 6, 6, 5, 5 plus Con
    assert "Thieves' Tools" in summary["Tools"] and "Stealth" in summary["Skills"]
    page.click("#wiz-create")
    page.wait_for_selector(".layout:not([hidden])")
    assert page.evaluate("state.classes") == [{"class": "Fighter", "subclass": "Champion", "level": 3}, {"class": "Rogue", "subclass": "", "level": 2}]
    assert page.evaluate("state.xp") == 6500
    assert page.evaluate("profBonus()") == 3
    assert "Fighter 3" in text(page, "#class-line") and "Rogue 2" in text(page, "#class-line")


def test_a_level_5_caster_and_its_feat(wizard, page):
    tick(page, "Wizard")
    field(page, "Wizard level").select_option("5")
    assert page.locator("#wizard select:has(option:text('Evoker'))").count() == 1
    page.locator("#wizard select:has(option:text('Evoker'))").select_option("Evoker")
    page.click("#wizard .wiz-steps button:text('Feats and hit points')")
    field(page, "Wizard level 4: General feat").select_option("Ability Score Improvement")
    raises = page.locator("#wizard .wiz-raises select")
    assert raises.count() == 2
    raises.nth(0).select_option("int")
    raises.nth(1).select_option("int")
    page.click("#wizard .wiz-steps button:text('Spells')")
    assert "Prepared spells (level 1 to 3)" in text(page, ".wiz-body")
    assert "Choose 4 cantrips" in text(page, ".wiz-body") and "Choose 9 spells" in text(page, ".wiz-body")
    page.click("#wizard .wiz-steps button:text('Class')")
    field(page, "Wizard level").select_option("2")
    assert "cleared" in page.inner_text(".toast") and "feats" in page.inner_text(".toast")
    assert page.locator("#wizard select:has(option:text('Evoker'))").count() == 0  # below level 3


def test_a_human_with_magic_initiate_as_its_versatile_feat(wizard, page):
    tick(page, "Fighter")
    nxt(page)
    field(page, "Background").select_option("Soldier")
    field(page, "Species").select_option("Human")
    traits = page.locator("#wiz-species-traits")
    assert "Choose 1 skill" in traits.inner_text()
    assert traits.locator("label.wiz-choice:has(b:text-is('Athletics'))").count() == 0  # the Soldier gives it
    field(page, "Origin feat").select_option("Magic Initiate")
    assert "Choose Magic Initiate's spells on the Spells step." in traits.inner_text()
    page.click("#wizard .wiz-steps button:text('Spells')")
    feat = page.locator("#wiz-species-feat-spells")
    assert "Magic Initiate (from Human)" in feat.locator("legend").inner_text()
    feat.locator("label.wiz-field:has(> span:text-is('Spell list')) select").select_option("Druid")
    feat.locator("label.wiz-field:has(> span:text-is('Spellcasting ability')) select").select_option("wis")
    for name in ["Druidcraft", "Guidance", "Goodberry"]:
        feat.locator(f"label.wiz-choice:has(b:text-is('{name}')) input").check()
    page.click("#wizard .wiz-steps button:text('Review')")
    problems = text(page, ".wiz-problems") if page.locator(".wiz-problems").count() else ""
    assert "species_feat" not in problems and "species_skills: choose 1 skill for Human" in problems
    page.click("#wizard .wiz-steps button:text('Origin')")
    field(page, "Origin feat").select_option("Alert")
    assert "species feat list" in page.inner_text(".toast")


def test_skilled_asks_for_three_skills_or_tools(wizard, page):
    tick(page, "Fighter")
    nxt(page)
    field(page, "Background").select_option("Soldier")
    field(page, "Species").select_option("Human")
    field(page, "Origin feat").select_option("Skilled")
    traits = page.locator("#wiz-species-traits")
    assert "Choose 3 skills or tools for Skilled: 0 chosen." in traits.inner_text()
    assert traits.locator("label.wiz-choice:has(b:text-is('Athletics'))").count() == 0  # the Soldier's
    assert traits.locator(".wiz-prof-picks label.wiz-choice:has(b:text-is('History'))").count() == 1
    traits.locator(".wiz-grid:not(.wiz-prof-picks) label.wiz-choice:has(b:text-is('History')) input").check()  # Skillful takes History...
    assert traits.locator(".wiz-prof-picks label.wiz-choice:has(b:text-is('History'))").count() == 0  # ...so Skilled no longer offers it
    for name in ["Medicine", "Nature", "Thieves' Tools"]:
        traits.locator(f".wiz-prof-picks label.wiz-choice:has(b:text-is(\"{name}\")) input").check()
    assert "Choose 3 skills or tools for Skilled: 3 chosen." in traits.inner_text()
    field(page, "Origin feat").select_option("Alert")
    assert "species feat proficiencies" in page.inner_text(".toast")


def test_review_lists_what_is_missing_and_goes_there(wizard, page):
    page.click("#wizard .wiz-steps button:text('Review')")
    assert page.is_disabled("#wiz-create")
    problems = text(page, ".wiz-problems")
    assert "class: choose a class" in problems
    page.locator(".wiz-problems li:has-text('background: choose') button").click()
    assert heading(page) == "Origin"


def test_changing_class_clears_what_it_made_wrong(wizard, page):
    tick(page, "Rogue")
    nxt(page)
    field(page, "Background").select_option("Criminal")
    page.click("#wizard .wiz-steps button:text('Skills')")
    for name in ["Acrobatics", "Athletics", "Deception", "Insight"]:
        tick(page, name)
    page.click("#wizard .wiz-steps button:text('Class')")
    tick(page, "Fighter")
    assert "Changed class: cleared skills" in page.inner_text(".toast")
    page.click("#wizard .wiz-steps button:text('Skills')")
    assert page.locator("#wizard input[type=checkbox]:checked").count() == 0


def test_skip_to_a_blank_sheet_or_cancel(wizard, page):
    page.click("#wiz-cancel")
    assert page.is_visible("#start-wizard")
    assert "SRD 5.2.1" in text(page, "#start-rules-status")  # the rules data chosen is still chosen
    page.click("#start-wizard")
    page.click("#wiz-blank")
    page.wait_for_selector(".layout:not([hidden])")
    assert page.evaluate("state.name") == "Warden of the Road"
    assert page.evaluate("state.classes") == []


def test_the_wizard_needs_rules_data(page, blank):
    page.goto(blank.as_uri())
    page.click("#start-wizard")
    assert "Choose rules data files first" in page.inner_text(".toast")
    assert page.locator("#wizard").count() == 0


def test_the_wizard_fits_a_phone(browser, blank, errors):
    ctx = browser.new_context(viewport={"width": 360, "height": 740}, device_scale_factor=2, is_mobile=True, has_touch=True)
    page = errors.watch(ctx.new_page())
    page.goto(blank.as_uri())
    page.set_input_files("#start-rules", str(RULES))
    page.wait_for_selector("#start-rules-status .rules-sources")
    page.click("#start-wizard")
    tick(page, "Paladin")
    for _ in range(7):
        assert page.evaluate("document.scrollingElement.scrollWidth <= window.innerWidth"), heading(page)
        if page.locator("#wiz-next").count() == 0:
            break
        nxt(page)
    ctx.close()
