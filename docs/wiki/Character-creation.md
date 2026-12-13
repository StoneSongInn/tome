# Character creation

Tome makes a character of level 1 to 20 from a handful of choices: class and level, background, species, ability scores, feats, skills, equipment and spells. A character can have up to three classes. Make them in the wizard on the start screen, or write them in a file for [`make-sheet.js`](Making-sheets.md). The same rules check the choices either way, and every problem says what would fix it.

## The wizard

On the start screen, choose rules data, type a name and press **Make a character…** (or Enter).

![The class step: a level 5 Cleric with its subclass, and multiclassing to add another class](images/wizard-class.png)

![The ability scores step: standard array, with the background's +2 and +1](images/wizard.png)

1. **Class:** hit die, saving throws, armor and spellcasting at a glance, with the class's rules text on demand. Then the level, the subclass once the level reaches it (level 3 in the SRD), and optionally a second and third class with their levels.
2. **Origin:** background (its ability increases, skills, tool and origin feat), species, lineage and size where the species has them, and two languages. A species that gives a skill or a feat of your choice (the Human's Skillful and Versatile) asks for them here.
3. **Ability scores:** the standard array, point buy (with the points left), rolls (4d6, dropping the lowest, rolled in the page) or scores typed in. Then the background's +2 and +1, or +1 to all three.
4. **Feats and hit points:** shown above level 1, or when level 1 grants a feat (a Fighter's Fighting Style). A feat for each level that grants one, with the abilities its increases raise, and hit points fixed or rolled.
5. **Skills:** the class's picks, with the background's skills already counted, a skill from a later class that gives one, and weapons to master for classes with Weapon Mastery.
6. **Equipment:** the first class's and background's options (items or gold), and a pick wherever an option offers one, such as a Holy Symbol.
7. **Spells:** for spellcasters, cantrips and prepared spells from each class's list, up to the spell level its class level reaches, with a line about each. When the origin feat grants spells (the Acolyte's and Sage's Magic Initiate), its list if it isn't named, the ability to cast them with, and its cantrips and spell, for any class.
8. **Details:** name, player, alignment and personality, all but the name optional.
9. **Review:** the finished character, or a list of what's left to choose, each with a button to its step.

![The review step: the finished character before it's made](images/wizard-review.png)

- **Moving around:** Back, Next, or any step from the list at the top. Changing an earlier choice clears only the later choices it makes wrong (a new class clears its skills, equipment and spells; a new level clears the feats and spells) and says which.
- **Nothing is made until Create.** **Create** opens the character on the sheet; **Create and save…** also asks where to save it. Its history starts with a version labelled "Created".
- **Skip to a blank sheet** leaves the wizard for an empty sheet to fill in yourself, as does **Blank sheet** on the start screen. **Cancel** goes back to the start screen, with the rules data still chosen.

## Choices files

The choices are flat JSON: keys with plain values, or lists of names.

```json
{
  "name": "Warden of the Road", "class": "Fighter", "background": "Soldier", "species": "Human", "size": "medium",
  "abilities": "standard_array", "str": 15, "dex": 13, "con": 14, "int": 8, "wis": 12, "cha": 10,
  "plus_2": "str", "plus_1": ["con"],
  "skills": ["Perception", "Survival"], "masteries": ["Greatsword", "Longbow", "Flail"], "languages": ["Dwarvish", "Giant"],
  "class_equipment": "A", "background_equipment": "A", "equipment_picks": ["Playing Cards"],
  "feats": ["Defense"]
}
```

The same Fighter at level 5, with two levels of Rogue (character level 7):

```json
{
  "class": "Fighter", "level": 5, "subclass": "Champion",
  "class_2": "Rogue", "level_2": 2, "skills_2": ["Stealth"],
  "feats": ["Defense", "Ability Score Improvement"], "improvements": ["str", "con"],
  "hp_method": "fixed",
  "masteries": ["Greatsword", "Longbow", "Flail", "Spear"]
}
```

(The other keys are as above.)

## Choices

| Key | | |
|---|---|---|
| `name` | text | Required. |
| `class`, `background`, `species` | name | Required, from the rules data. |
| `level` | number | Levels in `class`, 1 to 20. 1 when left out. |
| `subclass` | name | Required once `level` reaches the class's subclass level (the level of its "… Subclass" feature; 3 in the SRD). |
| `class_2`, `level_2`, `subclass_2` | | A second class, its levels and its subclass. Multiclassing needs 13 or more in the primary abilities of every class (Fighter: Strength or Dexterity). The class levels add up to at most 20. |
| `class_3`, `level_3`, `subclass_3` | | A third class, the same way. |
| `lineage` | name | Required when the species has lineages (an Elf's Drow, High Elf or Wood Elf Lineage). |
| `size` | `small` or `medium` | Required when the species can be either. |
| `abilities` | method | How the scores were made: `standard_array` (15, 14, 13, 12, 10, 8, one each), `point_buy` (8 to 15, at most 27 points), `rolled` (3 to 18) or `manual` (1 to 20). |
| `str` `dex` `con` `int` `wis` `cha` | number | The scores before the background's increases. |
| `plus_2`, `plus_1` | ability, abilities | The background's increases, among its three abilities: `plus_2` and one `plus_1`, or three `plus_1`. No score can go over 20. |
| `skills` | names | The class's skill picks, not counting the background's skills. If the background already gives most of the class's options, any other skill can make up the count. |
| `skills_2`, `skills_3` | names | The skill a later class gives when multiclassing into it (Bard, Ranger, Rogue in the SRD), from its list. |
| `feats` | names | A feat for each level that grants one, in the order the classes and levels give them: the first class's levels, then the second's. Each from the category the level grants (Fighting Style, General, Epic Boon); Ability Score Improvement is a General feat. Prerequisites of level, ability scores and spellcasting are checked; a feat can be taken once unless it's repeatable. |
| `improvements` | abilities | The ability each feat's increases go to, in feat order: two for Ability Score Improvement (the same ability twice for +2), one for a feat that raises one score. No score can go over 20, or 30 for an Epic Boon. |
| `hp_method` | `fixed` or `rolled` | How hit points go up after level 1. `fixed` (the default) is half the die + 1 each level. |
| `hp_rolls` | numbers | With `rolled`: one roll for each level after the first, in class order (the first class's dice, then the second's). |
| `masteries` | names | Weapons to master, for classes with Weapon Mastery: as many as the class with the most allows at its level, from weapons with a mastery property that the character is trained with. |
| `languages` | names | Two standard languages. Every character also knows Common, and any languages the species or background give. |
| `class_equipment`, `background_equipment` | letter | The starting equipment option chosen (`A`, `B`…), when the rules data has [starting equipment](../data-format.md#starting_equipment). |
| `equipment_picks` | names | One item for each choice in the chosen options, such as which Holy Symbol or Musical Instrument. |
| `cantrips`, `spells` | names | For spellcasters: as many cantrips and prepared spells as the class has at its level, from the class's spell list, up to the highest spell level of its slots. |
| `cantrips_2`, `spells_2`, `cantrips_3`, `spells_3` | names | The same for a second and third class, each counted as if it were the only class at its level. |
| `feat_list` | class | When the origin feat grants spells and the background doesn't name its list ("Magic Initiate (Cleric)" does): the class list they come from. |
| `feat_ability` | ability | The ability the origin feat's spells are cast with, when it offers a choice (Magic Initiate: `int`, `wis` or `cha`). |
| `feat_cantrips`, `feat_spells` | names | The origin feat's cantrips and spells, as many as it grants, from its list at its spell level. |
| `species_skills` | names | When the species gives skills of your choice (the Human's Skillful): any skill the character doesn't already have. |
| `species_feat` | name | When the species gives a feat (the Human's Versatile: an Origin feat). A feat that can't be repeated can't also be the background's. |
| `feat_proficiencies`, `species_feat_proficiencies` | names | When the origin feat or the species feat gives skill or tool proficiencies of your choice (Skilled: three): any skills or tools the character doesn't already have. |
| `species_feat_list`, `species_feat_ability`, `species_feat_cantrips`, `species_feat_spells` | | The species feat's spells, the same way as the origin feat's. Magic Initiate taken twice needs a different list each time. |
| `player`, `alignment`, `deity`, `personality`, `ideals`, `bonds`, `flaws`, `appearance`, `backstory`, `notes` | text | Optional. |

## What it works out

- **Ability scores:** the base scores, the background's increases and the feats', then class features that raise scores (the Barbarian's Primal Champion and the Monk's Body and Mind at level 20: two scores +4, to at most 25). Each score's base and background increase are recorded, so the Abilities page's score origins check agrees, and shows the feats' increases as other changes.
- **Hit points:** the first class's hit die plus the Constitution modifier at level 1; then, for each level, the fixed value or roll of that class's die plus the Constitution modifier (at least 1).
- **Experience points:** the least for the character level.
- **Proficiencies:** saving throws, armor, weapons and tools from the first class; the multiclass armor, weapons and tools of later classes; skills, tools and the origin feat from the background; languages; weapon masteries.
- **Feats:** each one on the Features page, except Ability Score Improvement, which shows only in the scores.
- **Species:** size and speed. Darkvision and traits come from the rules data on the sheet.
- **Limited uses:** the Resources page starts with the uses the class features and feats give, full: Second Wind, Rage, Bardic Inspiration, a feat's free cast and the like. A species trait's uses (Breath Weapon) are offered on the Resources page, to add with one click.
- **Equipment:** the items and gold of the options chosen. Armor and a shield the class is trained in are worn (one suit of armor), and weapons are equipped, ready on the Combat page.
- **Spells:** each class's cantrips and prepared spells; and the origin feat's, with the feat as their source and its spell always prepared when the feat says so. On the sheet the feat gets its own block with its ability, save DC and attack: see [Spells](Spells.md#spells-from-feats).
- **The choices themselves:** kept in the sheet file (as `build`), without the name and the other free text, so the character can be made again from them. [Level up](Levelling-up.md) adds each level's choices. A sheet filled in by hand has none.

To take the character higher later, use **Level up…** on the sheet: see [Levelling up](Levelling-up.md).

Everything stays editable on the sheet afterwards. Class features come from the rules data on the sheet. Spell slots, including a multiclass spellcaster's, are worked out by the sheet. The free cast of a feat's spell is offered on the Resources page, to add with one click.

## Checking a sheet against its choices

Everything on the sheet can be edited, which is how magic items, DM rulings and mistakes all get in. **Check…**, by **Level up…** on the Character page, makes the character again from the choices it keeps and lists where the sheet differs:

- species, lineage, size and background; classes, subclasses and levels;
- ability scores, maximum HP and speed;
- saving throws, skills (not Expertise, which you mark on the sheet), armor, weapons, tools, languages and weapon masteries;
- feats: one the choices give that's gone, or a feat from the rules data that they don't give (features of your own aren't counted);
- limited uses: one that's gone, or a different maximum.

Each line says what the sheet has and what the choices give, such as "Strength: 19 on the sheet; the choices give 17." A difference isn't always wrong. A Belt of Giant Strength or the DM may explain it, so the check only lists differences and changes nothing.

Hit points, items, money, spells and conditions aren't checked, because they change in play: prepared spells and a spellbook change, and so does what you carry.

Only a character made in the wizard or from a choices file can be checked, with its later levels taken with **Level up…**. A level added by editing the class level isn't in the choices, so it shows as a difference in the classes. If the rules data has changed since, or homebrew it used isn't loaded, the check says which choices no longer pass.
