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
    for name in ["Fire Bolt", "Light", "Mage Hand", "Magic Missile", "Shield", "Sleep", "Detect Magic"]:
        tick(page, name)
    nxt(page)
    nxt(page)
    assert heading(page) == "Review"
    page.click("#wiz-create")
    page.wait_for_selector(".layout:not([hidden])")
    assert page.evaluate("state.gp") == 55 + 50
    assert sorted(page.evaluate("state.spells.map(s => s.name)")) == ["Detect Magic", "Fire Bolt", "Light", "Mage Hand", "Magic Missile", "Shield", "Sleep"]
    assert page.evaluate("state.int") == 16
    assert page.evaluate("dirty") is True  # made, not saved yet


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
