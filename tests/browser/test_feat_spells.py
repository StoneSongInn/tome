"""Spells from feats on the sheet: Magic Initiate's block on the Spells page."""

import json
import subprocess

import pytest

from conftest import FAKE_FILES, ROOT, RULES, embed, open_sheet, text


@pytest.fixture(scope="session")
def sage_fighter():
    """A Fighter with the Sage background: Magic Initiate (Wizard), no spells yet."""
    script = f"""
      const R = require('./web/static/rules.js'), C = require('./web/static/create.js'), fs = require('fs');
      const built = R.build(R.load([{{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }}]));
      // The first background is the Acolyte, whose option A has a Holy Symbol to pick; the Sage's has none.
      const ch = {{ ...C.example('Fighter', built), background: 'Sage', name: 'Ink Quill', equipment_picks: [],
        feat_ability: 'int', feat_cantrips: ['Light', 'Fire Bolt'], feat_spells: ['Magic Missile'] }};
      const c = C.character(ch, built, {{ id: 'ink' }});
      // As if the feat's spells weren't chosen yet: these tests choose them on the sheet.
      c.spells = c.spells.filter(s => s.class !== 'Magic Initiate (Wizard)');
      delete c.features[0].spell_ability;
      c.resources = c.resources.filter(r => !r.name.startsWith('Free '));
      process.stdout.write(JSON.stringify(c));
    """
    return json.loads(subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def open_char(page, blank, rules_data, tmp_path, character, hash_="spells"):
    path = tmp_path / "fs.html"
    path.write_text(embed(embed(blank.read_text(), "character-data", character), "rules-data", rules_data))
    open_sheet(page, path.as_uri() + "#" + hash_, ready="document.querySelector('#features-auto details')")
    return page


def block(page):
    return page.locator("#spellcasting .feat-caster")


def add_spell(page, name):
    page.fill("#spell-add", name)
    page.keyboard.press("Enter")


def test_magic_initiate_casts_with_its_own_ability(page, blank, rules_data, tmp_path, sage_fighter):
    open_char(page, blank, rules_data, tmp_path, sage_fighter)
    assert sage_fighter["features"][0]["name"] == "Magic Initiate (Wizard)"
    assert block(page).locator("h3").inner_text() == "Magic Initiate (Wizard)"
    assert block(page).locator("text=save DC").count() == 0  # no ability chosen yet
    block(page).locator("select[aria-label='Magic Initiate (Wizard): Ability']").select_option("int")
    assert page.evaluate("state.features[0].spell_ability") == "int"
    pb, intel = page.evaluate("profBonus()"), (sage_fighter["int"] - 10) // 2
    assert str(8 + pb + intel) in block(page).inner_text()
    assert "Spell list" not in block(page).inner_text()  # the list is in the name

    # The source offers the Wizard list's cantrips and level 1 spells only.
    page.select_option("#spell-add-class", "Magic Initiate (Wizard)")
    offered = page.evaluate("[...document.querySelectorAll('#spell-options option')].map(o => o.value)")
    levels = set(page.evaluate(f"{json.dumps(offered)}.map(n => REF.spells.find(s => s.name === n).level)"))
    assert levels == {0, 1}
    assert page.evaluate(f"{json.dumps(offered)}.every(n => REF.spells.find(s => s.name === n).classes.includes('Wizard'))")
    assert "Cure Wounds" not in offered and "Fire Bolt" in offered and "Magic Missile" in offered
    for name in ["Fire Bolt", "Light", "Magic Missile"]:
        add_spell(page, name)
    mm = page.evaluate("state.spells.find(s => s.name === 'Magic Missile')")
    assert mm["class"] == "Magic Initiate (Wizard)" and mm["always_prepared"] is True
    assert "2/2" in block(page).inner_text() and "1/1" in block(page).inner_text()
    assert page.evaluate("spellAbility(state.spells.find(s => s.name === 'Fire Bolt')).ability") == "int"


def test_the_free_cast_is_tracked_and_restored(page, blank, rules_data, tmp_path, sage_fighter):
    c = json.loads(json.dumps(sage_fighter))
    c["features"][0]["spell_ability"] = "int"
    c["spells"] = [{"name": "Magic Missile", "class": "Magic Initiate (Wizard)", "prepared": True, "always_prepared": True, "notes": ""}]
    open_char(page, blank, rules_data, tmp_path, c, "resources")
    page.wait_for_selector("#use-checks .uc-name:text-is('Free Magic Missile')")
    page.locator("#use-checks .use-check:has(.uc-name:text-is('Free Magic Missile')) button:text-is('Add')").click()
    assert page.evaluate("state.resources.find(r => r.name === 'Free Magic Missile')") == {"name": "Free Magic Missile", "max": 1, "used": 0, "reset": "long"}
    page.goto(page.url.split("#")[0] + "#spells")
    page.locator(".spell-row:has(button:text-is('Magic Missile')) button.cast").click()  # a Fighter has no slots: the free cast is the only way
    assert page.evaluate("state.resources.find(r => r.name === 'Free Magic Missile').used") == 1
    assert page.is_disabled(".spell-row:has(button:text-is('Magic Missile')) button.cast")
    page.click("#btn-long-rest")
    page.click("#rest-dialog button:text-is('Take long rest')")
    assert page.evaluate("state.resources.find(r => r.name === 'Free Magic Missile').used") == 0


def test_a_feat_without_its_list_in_the_name_asks_for_it(page, blank, rules_data, tmp_path, sage_fighter, browser, errors):
    c = json.loads(json.dumps(sage_fighter))
    c["features"][0]["name"] = "Magic Initiate"
    open_char(page, blank, rules_data, tmp_path, c)
    block(page).locator("select[aria-label='Magic Initiate: Spell list']").select_option("Druid")
    assert page.evaluate("state.features[0].spell_list") == "Druid"
    page.select_option("#spell-add-class", "Magic Initiate")
    offered = page.evaluate("[...document.querySelectorAll('#spell-options option')].map(o => o.value)")
    assert "Cure Wounds" in offered and "Magic Missile" not in offered
    # Phone: the block fits.
    ctx = browser.new_context(viewport={"width": 360, "height": 740}, device_scale_factor=2, is_mobile=True, has_touch=True)
    ctx.add_init_script(FAKE_FILES)
    phone = errors.watch(ctx.new_page())
    open_char(phone, blank, rules_data, tmp_path, c)
    assert phone.evaluate("document.scrollingElement.scrollWidth <= window.innerWidth"), text(phone, "#spellcasting")
    ctx.close()
