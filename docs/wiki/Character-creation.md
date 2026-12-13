# Character creation

Tome makes a level 1 character from a handful of choices: class, background, species, ability scores, skills, equipment and spells. The same rules check the choices however they're made, and every problem says what would fix it.

The choices are flat JSON: keys with plain values, or lists of names.

```json
{
  "name": "Warden of the Road", "class": "Fighter", "background": "Soldier", "species": "Human", "size": "medium",
  "abilities": "standard_array", "str": 15, "dex": 13, "con": 14, "int": 8, "wis": 12, "cha": 10,
  "plus_2": "str", "plus_1": ["con"],
  "skills": ["Perception", "Survival"], "masteries": ["Greatsword", "Longbow", "Flail"], "languages": ["Dwarvish", "Giant"],
  "class_equipment": "A", "background_equipment": "A", "equipment_picks": ["Playing Cards"]
}
```

## Choices

| Key | | |
|---|---|---|
| `name` | text | Required. |
| `class`, `background`, `species` | name | Required, from the rules data. |
| `lineage` | name | Required when the species has lineages (an Elf's Drow, High Elf or Wood Elf Lineage). |
| `size` | `small` or `medium` | Required when the species can be either. |
| `abilities` | method | How the scores were made: `standard_array` (15, 14, 13, 12, 10, 8, one each), `point_buy` (8 to 15, at most 27 points), `rolled` (3 to 18) or `manual` (1 to 20). |
| `str` `dex` `con` `int` `wis` `cha` | number | The scores before the background's increases. |
| `plus_2`, `plus_1` | ability, abilities | The background's increases, among its three abilities: `plus_2` and one `plus_1`, or three `plus_1`. No score can go over 20. |
| `skills` | names | The class's skill picks, not counting the background's skills. If the background already gives most of the class's options, any other skill can make up the count. |
| `masteries` | names | Weapons to master, for classes with Weapon Mastery at level 1: weapons with a mastery property that the class is trained with. |
| `languages` | names | Two standard languages. Every character also knows Common, and any languages the species or background give. |
| `class_equipment`, `background_equipment` | letter | The starting equipment option chosen (`A`, `B`…), when the rules data has [starting equipment](../data-format.md#starting_equipment). |
| `equipment_picks` | names | One item for each choice in the chosen options, such as which Holy Symbol or Musical Instrument. |
| `cantrips`, `spells` | names | For spellcasters: as many cantrips and level 1 spells as the class prepares at level 1, from the class's spell list. |
| `player`, `alignment`, `deity`, `personality`, `ideals`, `bonds`, `flaws`, `appearance`, `backstory`, `notes` | text | Optional. |

## What it works out

- **Ability scores:** the base scores plus the background's increases. Each score's origin is recorded, so the Abilities page's score origins check agrees.
- **Hit points:** the class's hit die plus the Constitution modifier.
- **Proficiencies:** saving throws, armor, weapons and tools from the class; skills, tools and the origin feat from the background; languages; weapon masteries.
- **Species:** size and speed. Darkvision and traits come from the rules data on the sheet.
- **Equipment:** the items and gold of the options chosen. Armor and a shield the class is trained in are worn (one suit of armor), and weapons are equipped, ready on the Combat page.
- **Spells:** cantrips, and the level 1 spells, prepared.

Everything stays editable on the sheet afterwards. Spells from the origin feat (Magic Initiate's, for instance) aren't chosen here: add them on the Spells page.
