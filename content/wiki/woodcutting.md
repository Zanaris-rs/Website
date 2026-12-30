---
title: Woodcutting
category: Skills
world: second-age
summary: Normal trees give a few logs before they fall, falling trees can leave a log, and maples are worth training on.
---

```infobox
title: Woodcutting changes
Plugin: timber
Normal trees: fall on 1 log in 4
Windfall: 1 in 4 falls leave a log
Maples: success a quarter higher
New trees: 2 maples in Seers' Village
Unchanged: levels, experience, axes
```

The `timber` plugin retunes three things about Woodcutting and leaves the rest
of the skill exactly as Lost City has it.

## Normal trees last longer

In Lost City a normal tree falls on your **first** log, so low-level
woodcutting is mostly walking between trees. With timber a normal tree falls on
**1 log in 4**, so it gives about four logs before it goes. This covers every
kind of normal tree: dead, evergreen and snowy ones, the burnt tree and the
achey tree.

| Tree | Lost City | Second Age |
| --- | --- | --- |
| Normal trees | fall on the first log | fall on 1 log in 4 (about 4 logs) |
| Oak, willow, maple, yew, magic | fall on 1 log in 8 | unchanged |

How long a tree takes to grow back is unchanged.

## Windfalls

When an oak or better falls, **1 time in 4** it leaves one more log behind,
with its usual experience: *"The falling tree leaves a log behind."* You need
a free inventory slot for it. Over many trees that is about 3% more logs and
experience from those trees. It never happens to normal trees, or when the
logs go to Miscellania.

## Maples are worth training on

In Lost City maples are a poor stop between willows and yews: slow to cut for
the experience they give. With timber every axe succeeds on a maple **about a
quarter more often**.

| Axe | Level 45 | Level 60 | Level 75 | Level 99 |
| --- | --- | --- | --- | --- |
| Bronze | 6.2% → 7.4% | 7.4% → 8.6% | 7.8% → 10.2% | 10.2% → 12.5% |
| Iron | 9.0% → 11.3% | 10.5% → 12.9% | 11.7% → 14.8% | 14.8% → 18.4% |
| Steel | 12.1% → 15.2% | 14.5% → 17.6% | 16.0% → 19.9% | 19.9% → 24.6% |
| Black | 13.7% → 17.2% | 16.0% → 19.9% | 18.4% → 22.7% | 22.3% → 27.7% |
| Mithril | 15.2% → 19.1% | 17.6% → 21.9% | 19.9% → 25.4% | 24.6% → 30.9% |
| Adamant | 18.4% → 23.0% | 21.5% → 26.6% | 24.2% → 30.5% | 29.7% → 37.1% |
| Rune | 21.5% → 26.6% | 25.0% → 30.9% | 28.1% → 35.5% | 34.4% → 43.0% |

The chance is per attempt to cut a log, Lost City's figure first. Maples still
need level 45 and give 100 experience a log.

## Two new maples

Two more maple trees stand in **Seers' Village**, beside the ones already
there, at 2724, 3502 and 2718, 3503. They fell and grow back like any maple.

## Settings

| Setting | Default | |
| --- | --- | --- |
| `normal_fell_chance` | 4 | a normal tree falls on 1 log in this many |
| `windfall_chance` | 4 | 1 fall in this many leaves a log behind |
