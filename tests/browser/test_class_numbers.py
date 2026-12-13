"""Class features that change speed, hit points and AC on the sheet (#30)."""

import json
import subprocess

import pytest

from conftest import ROOT, RULES, embed, open_sheet


@pytest.fixture(scope="session")
def made():
    """A Barbarian 5, a Monk 6, a Ranger 6 and Draconic Sorcerers 2 and 3, as character creation makes them."""
    script = f"""
      const R = require('./web/static/rules.js'), C = require('./web/static/create.js'), fs = require('fs');
      const built = R.build(R.load([{{ name: 'srd-5.2.1.jsonl', data: fs.readFileSync({json.dumps(str(RULES))}) }}]));
      const make = (cls, level, more = {{}}) => C.character({{ ...C.example(cls, built, level), ...more }}, built, {{ id: `${{cls}}-${{level}}` }});
      process.stdout.write(JSON.stringify({{
        barbarian5: make('Barbarian', 5), monk6: make('Monk', 6), ranger6: make('Ranger', 6),
        sorcerer2: make('Sorcerer', 2), sorcerer3: make('Sorcerer', 3, {{ subclass: 'Draconic Sorcery' }}),
      }}));
    """
    return json.loads(subprocess.run(["node", "-e", script], cwd=ROOT, check=True, capture_output=True, text=True).stdout)


def open_char(page, blank, rules_data, tmp_path, character):
    path = tmp_path / "c.html"
    path.write_text(embed(embed(blank.read_text(), "character-data", character), "rules-data", rules_data))
    return open_sheet(page, path.as_uri(), ready="document.querySelector('#features-auto details')")


def wear(page, *names):
    """Equip only these items (added if missing), and redraw."""
    page.evaluate("""(names) => {
      for (const it of state.items) it.equipped = false;
      for (const n of names) {
        let it = state.items.find((i) => i.name === n);
        if (!it) { it = { name: n, qty: 1, weight: 0, notes: '' }; state.items.push(it); }
        it.equipped = true;
      }
      recompute();
    }""", list(names))


def speed(page):
    return page.evaluate("effectiveSpeed()")


@pytest.mark.parametrize("who,feature,bonus,stopper", [
    ("barbarian5", "Fast Movement", 10, "Plate Armor"),
    ("ranger6", "Roving", 10, "Chain Mail"),
    ("monk6", "Unarmored Movement", 15, "Shield"),
])
def test_speed_features_and_what_stops_them(page, blank, rules_data, tmp_path, made, who, feature, bonus, stopper):
    c = made[who]
    open_char(page, blank, rules_data, tmp_path, c)
    wear(page)
    s = speed(page)
    assert s["speed"] == c["speed"] + bonus
    assert any(r[0].startswith(feature) and r[1] == f"+{bonus} ft" for r in s["calc"]["rows"])
    assert page.inner_text("#speed-effective").startswith(str(c["speed"] + bonus))
    wear(page, stopper)
    s = speed(page)
    assert s["speed"] == c["speed"] - (10 if stopper == "Plate Armor" and c["str"] < 15 else 0)
    assert any(n.startswith(f"{feature}: no +{bonus} ft while wearing") for n in s["calc"]["notes"])


def test_the_monk_keeps_its_bonus_in_light_clothes_but_not_leather(page, blank, rules_data, tmp_path, made):
    open_char(page, blank, rules_data, tmp_path, made["monk6"])
    wear(page, "Leather Armor")
    assert speed(page)["speed"] == made["monk6"]["speed"]


def test_draconic_resilience_hit_points_and_armor_class(page, blank, rules_data, tmp_path, made):
    c = made["sorcerer3"]
    open_char(page, blank, rules_data, tmp_path, c)
    calc = page.evaluate("hpCalc()")
    assert calc["total"] == c["max_hp"]  # creation includes it
    assert ["Draconic Resilience: +1 × 3 Sorcerer levels", "+3"] in calc["rows"]
    wear(page)
    dex, cha = (c["dex"] - 10) // 2, (c["cha"] - 10) // 2
    ac = page.evaluate("computeAC()")
    assert ac["ac"] == 10 + dex + cha and ac["calc"]["formula"] == "Draconic Resilience: 10 + Dex + Cha"
    assert page.inner_text("#ac") == str(10 + dex + cha)
    wear(page, "Leather Armor")
    assert page.evaluate("computeAC().ac") == 11 + dex


def test_draconic_resilience_from_a_level_up_matches_creation(page, blank, rules_data, tmp_path, made):
    open_char(page, blank, rules_data, tmp_path, made["sorcerer2"])
    page.click("#btn-level-up")
    page.wait_for_selector("#levelup-dialog[open]")
    page.locator("#levelup-dialog label.wiz-field:has(> span:text-is('Sorcerer Subclass')) select").select_option("Draconic Sorcery")
    spells = page.locator("#levelup-dialog fieldset:has(legend:text('New Sorcerer spells')) label.wiz-choice input")
    spells.nth(0).check()
    spells.nth(1).check()
    assert "Hit points +9" in page.inner_text("#levelup-dialog .lu-changes")  # 4 + Con 2, and Draconic Resilience's 3
    page.click("#lu-apply")
    page.wait_for_selector("#levelup-dialog", state="hidden")
    assert page.evaluate("state.max_hp") == made["sorcerer3"]["max_hp"]
