---
title: Hot forging
category: Skills
world: second-age
summary: Heat bars into a glowing billet at a forge, then strike it on the beat for less metal and more experience.
---

```infobox
title: Hot forging
Skill: Smithing
Plugin: hot_forge
Forge: west Varrock smithy
Needs: bars, coal, a hammer
Metal saved: up to a quarter
Experience: up to 2.41 times
```

**Hot forging** is a second way to smith. Instead of hammering cold bars at an
anvil, you heat them in a **forge** into one glowing **billet**, then strike
it at the anvil **on the beat**. Clean strikes waste less metal and give more
experience; sloppy ones cost what cold smithing costs. Smithing cold works
exactly as before.

## The forge

The forge stands in the **west Varrock smithy**, beside the anvils: *"A small
smith's forge. Heat bars in it with coal, then work them at the anvil."*
**Inspect** reminds you how it works, and how much metal you have put by.

## How to

1. **Heat.** Use bars on the forge with coal in your inventory. Every bar of
   that metal you carry goes in, with **one coal**, and comes out as a
   glowing billet. Bronze, iron, steel, mithril, adamantite and runite all
   work; metals can't be mixed.
2. **Choose.** Use the billet on an anvil. The usual smithing menu opens,
   counting the billet's metal as bars. Pick an item: *"You mark out a
   platebody on the billet."* The game remembers your choice, even after you
   log out.
3. **Strike.** Use the glowing billet on the anvil. An item takes **one strike
   for each bar** it costs, so a platebody takes five.
4. **Reheat.** Use the billet on the forge again, for one more coal, whenever
   it cools. Work in progress carries across heats.

## The beat

A swing of the hammer takes two ticks. A strike is **clean** when the billet
is glowing and you strike the moment the last swing lands: on the beat.

| Heat | For | Strikes |
| --- | --- | --- |
| Glowing | 6 seconds after it leaves the forge | clean on the beat, rough off it |
| Cooling | the next 2.4 seconds | always rough |
| Cold | after that, or after you log out | none: back to the forge |

A glow lasts long enough for **five strikes on the beat**, one platebody, if
you go straight to the anvil. Strike too soon and the hammer glances off,
costing nothing but time.

## What a clean strike is worth

| | Cold smithing | Every strike rough | Every strike clean |
| --- | --- | --- | --- |
| Metal used | 1 bar per bar | 1 bar per bar | 3/4 of a bar per bar |
| Experience | 1x | 1x | 2.41x |

Each clean strike saves a quarter of a bar and adds 1.41 bars' worth of
experience. A perfect platebody uses 3.75 bars. Experience per bar of the item
at perfect play:

| Metal | Cold | Perfect hot |
| --- | --- | --- |
| Bronze | 12.5 | 30.1 |
| Iron | 25 | 60.25 |
| Steel | 37.5 | 90.4 |
| Mithril | 50 | 120.5 |
| Adamant | 62.5 | 150.6 |
| Rune | 75 | 180.75 |

Hot forging is slower per item than cold smithing, so the gain an hour is
smaller than the gain per bar.

## Leftovers

**No metal is ever lost.** What one item doesn't use stays in the billet for
the next. Less than a bar left over is put by as **offcuts** of that metal,
and goes into your next billet of it. **Break up** turns a cold billet back
into whole bars, putting the scraps by. A billet can't be dropped: *"Break the
billet up first, or the metal in it is lost."*

## Settings

| Setting | Default | |
| --- | --- | --- |
| `glow_ticks` | 10 (6 seconds) | how long a heat glows |
| `dull_ticks` | 4 (2.4 seconds) | how long it can still be struck, roughly, after that |
| `clean_saving` | 25 | hundredths of a bar each clean strike saves |
| `clean_xp_bonus` | 141 | percent of a bar's experience each clean strike adds |
