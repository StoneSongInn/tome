# Rules data

Spells, classes, items, feats and the rest come from data files in Tome's [format](../data-format.md): one JSON record per line (`.jsonl`), or a JSON array (`.json`).

- **Choosing files:** on the start screen, or later with **Rules data** in the top bar (under **⋯** on a phone). New files replace a sheet's rules data, except the sources you tick to keep: to add homebrew to a sheet, tick what it has and choose your file. Before anything changes, Tome lists the character's class, species, background, spells and items that the new rules data doesn't define; those stay on the sheet as your own entries.
- **Rules data built in:** a copy of Tome can come with rules data already in it, as the `tome.html` of releases after v0.1.0 does (the SRD 5.2.1). `tome-no-rules.html` in the same release has none. The start screen lists it, ticked: add your own files to it, or untick it to use only yours. Files that define something it already has can't be added to it, so untick it for those. To build such a copy, run `node scripts/build.js --rules FILE` (repeat `--rules` for more files). The files' licenses apply to that copy, so share it only if they allow it.
- **Checks:** every file is checked before it's used, and if any check fails, nothing changes. Each problem names its file and line (or record number in a `.json` file). A sheet's copy is checked again each time it opens.
- **Checking and fixing as you write:** `node scripts/lint-data.js FILE` runs the same checks with a hint for each problem, and `--fix` fixes what it safely can. See [checking data files](../data-format.md#checking-data-files).
- **Licenses and attribution:** a file's license is its own business. Each file starts with a `source` record giving its title, license and the attribution that license requires, which every sheet using it shows in its footer.

## Files to start with

- **SRD 5.2.1:** [`srd-5.2.1.jsonl`](https://github.com/StoneSongInn/srd-data/releases/latest) is the System Reference Document 5.2.1 (CC-BY-4.0, with its attribution), checked against the official PDF. It has its own repository, [srd-data](https://github.com/StoneSongInn/srd-data), and releases after v0.1.0 come with it.
- **Homebrew:** [`examples/homebrew.jsonl`](../../examples/homebrew.jsonl) is a small invented file with a few records of every kind. Choose it alongside other files to add your own content.
- **Your own files:** if you work in the repository, keep them in `rules/`, which git ignores.
