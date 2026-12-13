# Making sheets from the command line

`scripts/make-sheet.js` makes finished sheet files from [character choices](Character-creation.md): one character, or a whole party of pregenerated characters. It needs [Node.js](https://nodejs.org) 20 or later and nothing else.

```sh
node scripts/make-sheet.js --example Fighter --rules tests/data/srd-5.2.1.jsonl > fighter.json   # choices to start from
node scripts/make-sheet.js --example Wizard --level 5 --rules tests/data/srd-5.2.1.jsonl          # a level 5 Wizard
node scripts/make-sheet.js fighter.json --rules tests/data/srd-5.2.1.jsonl                       # -> example-fighter.html
node scripts/make-sheet.js party/*.json --rules tests/data/srd-5.2.1.jsonl --rules rules/homebrew.jsonl -o sheets/
```

- **Choices:** a `.json` file holds one character, and a `.jsonl` file one per line. The keys are those in [Character creation](Character-creation.md#choices).
- **`--example CLASS`:** prints choices for that class that pass the checks: the first background and species, the standard array, option A of the equipment, and the first of the origin feat's spells when it grants some. Edit them from there.
- **`--level N`:** with `--example`, a character of that level (1 to 20): the first subclass, Ability Score Improvements to the class's best abilities, and the spells of that level.
- **`--rules FILE`:** the rules data the characters use, given as often as needed. Each sheet keeps a copy, as a saved sheet does.
- **`-o DIR`:** where the sheets go; the current folder by default. Each is named as Save names it (`warden-of-the-road.html`).
- **`--force`:** replace sheets that already exist. Without it, nothing is overwritten.
- **`--template FILE`:** the copy of `tome.html` to use. By default, `dist/tome.html`, built first if it's missing.

Every problem in every character is listed with its file and line, the same way the [data linter](../data-format.md#checking-data-files) lists them, and if there's any problem no sheet is written:

```text
party.jsonl:2: class: "Wizzard" isn't a class in the rules data (did you mean "Wizard"?)
party.jsonl:3: skills: Soldier already gives Athletics; choose another
2 problems: no sheets written.
```

A sheet made this way is the same as one saved from Tome: open it in a browser, or through **Open a sheet file…**. Its history starts with a version labelled "Created".

**Exit status:** 0 when every sheet is written, 1 for problems, 2 for a mistake in the command.
