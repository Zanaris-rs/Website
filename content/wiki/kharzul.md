---
title: Kharzul
category: Bosses
world: second-age
summary: The Ash Fiend, a level 238 demon in the Demonic Ruins who enrages at half health.
---

```infobox
title: Kharzul, the Ash Fiend
Combat level: 238
Hitpoints: 280
Where: Demonic Ruins, level 46 Wilderness
Aggressive: yes, at any level
Multi-combat: always
Respawn: 90 seconds
Weakness: stab; Silverlight
Unique: [[Ashen cape]] (1/24)
Members: yes
Plugin: kharzul
```

*"A demon of cinder and ash. The ruins have been warm since he came."*

**Kharzul** is a demon boss in the Demonic Ruins, at level 46 Wilderness
(3302, 3880), among the lesser and greater demons. He is the strongest of the
Second Age bosses and fights in two phases. He is always multi-combat, so a
group can fight him wherever he stands, and so can anyone else.

## Stats

| Attack | Strength | Defence | Magic | Stab | Slash | Crush | Magic def | Ranged def |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 190 | 190 | 170 | 160 | +60 | +80 | +70 | +40 | +90 |

He attacks every 3 seconds, and every 2.4 seconds once enraged. He is a demon,
so Silverlight hits him 60% harder.

## Attacks

| Attack | Max hit | How to avoid it |
| --- | --- | --- |
| Melee | 20 | Protect from Melee; only when you are next to him |
| Fire volley | 28 | Protect from Magic blocks it fully |
| Ash fall | 32 | Step off the marked square |

- **Fire volley.** A wave of fire at every player within 10 squares he can
  see, each rolled against their own magic defence.
- **Ash fall.** *"Ash begins to fall around you..."* He marks the square
  under every player nearby; three ticks later it lands on anyone still
  standing there. No prayer protects you, but an [[Ashen sigil]] in your
  inventory halves it.

When you stand back from him he uses only the volley and the ash fall, then
walks in.

## Enrage

At **half his hitpoints** he roars *"The ash remembers!"* and two **cinder
spawn** break loose from him. They never fight back; they drift towards him
and, if they reach him, each heals him **25 hitpoints**. Kill them first:
each has 14 hitpoints and vanishes after three minutes. After the enrage he
swings faster and favours the ash fall.

## Drops

Every kill drops **ashes**, and one roll on his main table.

| Drop | Amount | Chance |
| --- | --- | --- |
| [[Ashen cape]] | 1 | 1/24 |
| Clue scroll (hard) | 1 | 1/64 |
| Rune longsword | 1 | 3/32 |
| Adamant platebody | 1 | 5/64 |
| Rune full helm | 1 | 1/32 |
| Rune axe | 1 | 1/64 |
| Fire runes | 300 | 3/32 |
| Chaos runes | 80 | 5/64 |
| Death runes | 40 | 1/16 |
| Blood runes | 20 | 3/64 |
| Law runes | 25 | 3/64 |
| Coal (noted) | 120 | 5/64 |
| Adamantite bars | 2-4 | 3/64 |
| Runite bar | 1 | 1/32 |
| Yew logs (noted) | 75 | 1/16 |
| Sharks | 3 | 1/16 |
| Coins | 2,000-6,000 | 3/32 |
| Rare drop table | | 3/64 |
| Gem drop table | | 1/32 |

The cape and the clue are rolled on top of the main table. A clue only drops
on members worlds, and only if you don't already carry one. The game keeps
your **kill count**.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `enrage_percent` | 50 | share of his hitpoints at which he enrages |
| `spawn_heal` | 25 | hitpoints a cinder spawn restores |
| `volley_maxhit` | 28 | fire volley max hit |
| `ashfall_maxhit` | 32 | ash fall max hit |
| `cape_drop_rate` | 24 | 1 in this many kills drops the cape |
| `sigil_drop_rate` | 128 | 1 in this many greater or black demon kills drops the sigil |
