# Levelling up

**Level up…** on the Character page, by the class list, takes the character one level higher: in a class it has, or in a new one (multiclassing). It uses the same rules data and checks as [character creation](Character-creation.md), and asks only for what the new level brings.

The class line at the top of the sheet says "Level up available" once the character's XP reaches the next level. Levelling up doesn't need the XP, though: it raises the XP to the new level's minimum if it was lower.

![The Level up dialog: a Wizard going from level 4 to 5, with a rolled hit die and two new level 3 spells](images/level-up.png)

## The dialog

- **Class:** each class the character has, with its next level, or **Or multiclass into a new class**. Each new class shows the score it needs. Multiclassing needs 13 or more in the primary abilities of the new class and of every class the character already has (Fighter: Strength or Dexterity). The dialog shows each class's requirement as met or not.
- **Hit points:** the fixed value (half the class's hit die + 1), or **Roll**: type in a real die's result, or press the button that rolls the class's die (**Roll d8**, say). Your Constitution modifier is added, for at least 1 in all.
- **Subclass:** when the level reaches it (level 3 in the SRD) and there's none yet.
- **Feat:** when the level grants one, from its category (General, Fighting Style or Epic Boon) and the feats the character can take. Its rules text is on hand. A feat that raises scores asks which; for Ability Score Improvement, choose the same ability twice for +2. A feat that gives skills or tools of your choice asks for them, from those the character doesn't have. Prerequisites are checked against the character's level and scores.
- **New cantrips and spells:** as many as the class's counts grow by at this level, from the class's spells the character doesn't have yet, newest spell level first.
- **Weapon Mastery:** the new weapons, when the count grows.
- **Skill:** a new class that gives one when multiclassing (Bard, Ranger and Rogue in the SRD).

Anything still to choose is listed under the choices, and **Level up** stays disabled until there's nothing left. Then the list shows what the level brings.

## What changes

- **Class:** the class level goes up, or the new class is added at level 1 with its subclass if chosen. Its features appear on the Features page.
- **Limited uses:** new ones are added (Action Surge at Fighter 2; a Goliath's Large Form at character level 5), and maximums and recharges that change are updated (3 Rages at Barbarian 3; Bardic Inspiration back on a short rest from Bard 5; Breath Weapon as the proficiency bonus grows). Uses already spent stay spent, and uses of your own are left alone.
- **Hit points:** maximum and current HP go up by the same amount. When a feat raises the Constitution modifier, every earlier level gains a hit point for each point of modifier, as the rules give.
- **Scores:** raised by the feat's increases, and by a class feature that raises scores when the level reaches it (Primal Champion at Barbarian 20: Strength and Constitution +4, to at most 25). Score origins (Abilities page) shows them as other changes, and accepts the feature's maximum.
- **Feats:** added on the Features page. Ability Score Improvement shows only in the scores.
- **Training:** a new class adds its multiclass armor, weapons and tools (for example, a Rogue adds Light armor and Thieves' Tools), and the skill chosen.
- **Spells:** the new cantrips, and the new spells, prepared.
- **Weapon Mastery:** the new weapons.
- **The choices:** a character made in the wizard or from choices keeps them in its file; the level's choices are added to them.

The sheet works out the rest: proficiency bonus, spell slots (including a multiclass spellcaster's), Hit Dice, attack and spell numbers.

## Undo and history

A level up is a single undo step: **Undo** (Ctrl+Z) puts the character back as it was. It is labelled like "Level 5 (Wizard 5)", and that label becomes the next saved version's in [History](Files-and-history.md), so finding where a level was taken is easy.

Everything stays editable on the sheet. To change a level after the fact, edit the class level and the rest by hand, or go back to the version before it in History.
