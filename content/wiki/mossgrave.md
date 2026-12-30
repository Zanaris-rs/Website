---
title: Mossgrave
category: Bosses
world: second-age
summary: A bog wyrm among the Wilderness green dragons; breathes fire from range and poisons the ground.
---

```infobox
title: Mossgrave
Combat level: 142
Hitpoints: 250
Where: level 38 Wilderness, with the green dragons
Aggressive: yes, at any level
Multi-combat: always
Respawn: 2 minutes
Unique: [[Bogscale body|Bog scale]] (1/20)
Members: yes
Plugin: mossgrave
```

*"A bog wyrm, old enough that things grow on her."*

**Mossgrave** is a bog wyrm among the green dragons of the deep Wilderness,
at level 38 (3102, 3816). She is a dragon in all but name: bring an
anti-dragon shield. Unlike a green dragon, she **breathes fire from range**.

## Stats

| Attack | Strength | Defence | Magic | Stab | Slash | Crush | Magic def | Ranged def |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 105 | 108 | 100 | 90 | +40 | +70 | +70 | +50 | +40 |

## Attacks

| Attack | Max hit | How to avoid it |
| --- | --- | --- |
| Bite | 12 | Protect from Melee |
| Dragonfire | 50 | an anti-dragon shield (5), Protect from Magic (10), an antifire potion (15 less) |
| Miasma | 10, and poison | Step off the marked square |

**Miasma.** *"The bog bubbles and heaves beneath your feet..."* She marks the
square under every player within 10 squares; three ticks later a cloud of
miasma engulfs anyone still there, for up to 10 and a **poison** that deals
about 7 more over the next minute and a half.

From a distance she uses only dragonfire and miasma.

## Wyrmlings

At **half her hitpoints** she shrieks, and two eggs in the mud crack open:
two **wyrmlings** (level 48, 50 hitpoints, like a baby dragon) hatch beside
her, and she uses miasma more often. Wyrmlings vanish when she dies, or after
five minutes, and each drops babydragon bones.

## Drops

| Drop | Amount | Chance |
| --- | --- | --- |
| Dragon bones | 1 | always |
| Green dragonhide | 2 | always |
| [[Bogscale body|Bog scale]] | 1 | 1/20 |
| Clue scroll (hard) | 1 | 1/48 |
| Green dragonhide | 1 | 1/4 |
| Nature runes | 10-20 | 5/32 |
| Law runes | 5-10 | 1/8 |
| Coins | 400-1,500 | 3/16 |
| Mithril kiteshield | 1 | 1/16 |
| Adamant full helm | 1 | 1/32 |

She takes two to three minutes to kill where a green dragon takes under
thirty seconds, so green dragons give more hides an hour; she gives the
better table and the scale. The game keeps your **kill count**.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `enrage_percent` | 50 | share of her hitpoints at which the wyrmlings hatch |
| `miasma_maxhit` | 10 | miasma max hit |
| `miasma_poison` | 6 | miasma poison strength |
| `scale_drop_rate` | 20 | 1 in this many kills drops the scale |
