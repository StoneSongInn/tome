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


def ac_without_data(page):
    """AC with the Unarmored Defense fields taken out of the data: the by-class fallback."""
    return page.evaluate("""() => {
      const all = OFFLINE.class_features;
      OFFLINE.class_features = all.map((f) => (f.name === 'Unarmored Defense' ? { ...f, unarmored_ac: null, unarmored_no_shield: false } : f));
      loadClassFeatures();
      const ac = computeAC();
      OFFLINE.class_features = all;
      loadClassFeatures();
      return ac;
    }""")


@pytest.mark.parametrize("who,ability", [("barbarian5", "con"), ("monk6", "wis")])
def test_unarmored_defense_from_the_data_matches_the_old_rule(page, blank, rules_data, tmp_path, made, who, ability):
    c = made[who]
    open_char(page, blank, rules_data, tmp_path, c)
    wear(page)
    ac = page.evaluate("computeAC()")
    assert ac["ac"] == 10 + (c["dex"] - 10) // 2 + (c[ability] - 10) // 2
    assert ac["calc"]["formula"] == f"Unarmored Defense: 10 + Dex + {ability.capitalize()}"
    assert ac_without_data(page)["ac"] == ac["ac"]


def test_a_monk_with_a_shield_loses_unarmored_defense(page, blank, rules_data, tmp_path, made):
    c = made["monk6"]
    open_char(page, blank, rules_data, tmp_path, c)
    page.evaluate("state.proficiencies.push({ kind: 'armor', name: 'Shields' })")
    wear(page, "Shield")
    ac = page.evaluate("computeAC()")
    assert ac["calc"]["formula"] == "no armor: 10 + Dex modifier"
    assert ac["ac"] == 10 + (c["dex"] - 10) // 2 + 2
    assert "Unarmored Defense (Monk): not with a Shield." in ac["calc"]["notes"]
    assert ac_without_data(page)["ac"] == ac["ac"]


def test_a_barbarian_monk_takes_the_better_unarmored_defense(page, blank, rules_data, tmp_path, made):
    open_char(page, blank, rules_data, tmp_path, made["barbarian5"])
    page.evaluate("state.classes = [{ class: 'Barbarian', subclass: '', level: 1 }, { class: 'Monk', subclass: '', level: 1 }];"
                  "state.dex = 14; state.con = 16; state.wis = 12; loadClassFeatures(); recompute()")
    wear(page)
    ac = page.evaluate("computeAC()")
    assert [ac["ac"], ac["calc"]["formula"]] == [15, "Unarmored Defense (Barbarian): 10 + Dex + Con"]
    assert any(n.startswith("The best of: Unarmored Defense (Barbarian) 15, Unarmored Defense (Monk) 13") for n in ac["calc"]["notes"])
    page.evaluate("state.wis = 18; recompute()")
    assert page.evaluate("computeAC().calc.formula") == "Unarmored Defense (Monk): 10 + Dex + Wis"
    assert page.inner_text("#ac") == "16"


def test_martial_arts_needs_no_armor_and_no_shield(page, blank, rules_data, tmp_path, made):
    c = made["monk6"]
    open_char(page, blank, rules_data, tmp_path, c)
    page.evaluate("state.str = 12; state.dex = 16; recompute()")
    strength, dexterity = 1, 3
    rows = "attackRows().map(a => [a.name, a.dmg, a.dc ?? null, a.notes.map(n => n[0])])"

    wear(page, "Spear")
    melee, thrown, unarmed = page.evaluate(rows)
    assert melee[1] == f"1d8+{dexterity} piercing"  # its own two-handed die is no better
    assert thrown[1] == f"1d8+{dexterity} piercing"
    assert unarmed[1] == f"1d8+{dexterity} bludgeoning"
    assert unarmed[2] == 8 + dexterity + 3
    assert ["Martial Arts die (instead of 1d6)", "1d8"] in page.evaluate("attackRows()[0].dmgCalc().rows")

    wear(page, "Spear", "Shield")
    melee, thrown, unarmed = page.evaluate(rows)
    assert melee[1].startswith("1d6") and unarmed[1] == f"{1 + strength} bludgeoning"
    assert unarmed[2] == 8 + strength + 3
    assert all("no Martial Arts" in r[3] for r in (melee, thrown, unarmed))
