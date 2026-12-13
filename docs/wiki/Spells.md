# Spells

- **Prepared:** click a spell to cycle it through not prepared, prepared, and always prepared (oath spells and the like, which don't count against the class limit). Cantrips and prepared spells are checked against the class tables.
- **Cast** spends the slot and switches on the spell's effect; see [Combat](Combat.md#casting). Slots are tracked per level, and multiclass slots are worked out for you. Pact slots come from the rules data's class rows; for data without them, the SRD Warlock's table is used, and hovering the slots says which.
- **Free casts** written in a spell's notes ("1 free cast per long rest") are tracked as uses.

## Spells from feats

A feat that grants spells in the rules data, such as Magic Initiate, gets its own block next to the class casters: the ability its spells are cast with (choose it there when the feat offers a choice), its save DC and attack, and its cantrips and spells counted against what it grants. A feat named with its list, as a background gives it ("Magic Initiate (Wizard)"), uses that list; otherwise choose the list in the block.

- **Adding spells:** choose the feat as the source in the add box. It offers only the feat's list, at the levels the feat grants. Spells the feat keeps always prepared are added that way.
- **Free casts:** a feat whose spells can be cast once without a slot offers a "Free …" use for each on the Resources page. Once added, **Cast** can spend it, and a rest restores it.
- **Rolls:** the feat's spells use its ability on the Combat page.

## Preparing spells

**Prepare spells…** (on the Spells page, and offered after a long rest) lists your prepared spells against the class limit, with the class's rule: Clerics and Druids re-pick any number from their list, Wizards from their spellbook, Paladins and Rangers swap one; other casters change spells only when they level up.

Each spell shows how often you've cast it and how many long rests ago. Spells unused for three long rests are marked as candidates to swap out. The change is one Undo step, and [Ask](Ask.md) answers "which prepared spells am I not using?".
