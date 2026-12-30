---
title: Second Age
category: Second Age
world: second-age
summary: New content written as plugins that install alongside Lost City; open source, not on zanaris.rs.
---

```infobox
title: Second Age
Revision: 289
Plugins: 10 with content, 2 demonstrations
Licence: MIT (the plugin sources)
Source: [04SecondAge](https://github.com/Zanaris-rs/04SecondAge)
Needs: the [[Plugin API]] tooling
On zanaris.rs: no
```

**Second Age** is new content for Lost City, written as **plugins**. A plugin
is a folder of configs, scripts and a manifest that installs alongside the
game without editing Lost City's own files, and can be taken out again. The
zanaris.rs worlds don't run any of it: they stay true to Lost City. Second Age
is open source, for playing on a world of your own.

## What it adds

| Plugin | Adds | Article |
| --- | --- | --- |
| kharzul | a two-phase demon boss in the Wilderness | [[Kharzul]] |
| grizzlemaw | a free-to-play bear boss west of Lumbridge | [[Grizzlemaw]] |
| gurgle | a river troll who eats the fish in your pack | [[Gurgle]] |
| forgebound | an iron golem in the Dwarven Mine | [[Forgebound]] |
| mossgrave | a bog wyrm among the Wilderness green dragons | [[Mossgrave]] |
| dragon_scimitar | the dragon scimitar, missing from this revision | [[Dragon scimitar]] |
| gull_isle | an island off Port Sarim, and a sou'wester | [[Gull Isle]] |
| timber | Woodcutting retuned | [[Woodcutting]] |
| hot_forge | hot forging, a new way to smith | [[Hot forging]] |
| necromancy | fifteen prayers that raise an undead helper | [[Necromancy]] |

Two more, `ghost_chest` and `wandering_spirit`, are small demonstrations for
plugin authors rather than content to play. A third, `testkit`, holds
developer test commands and should never be on a live world.

## How it is balanced

New content is held to written rules, so it adds variety without making the
2005 game obsolete:

- **Drops fit the monster.** A troll drops fish, a golem drops ore, and those
  drops feed a skill. They are mostly raw and unnoted, so a boss is a worse
  money trip than the ordinary monsters it lives among.
- **Uniques are sidegrades.** A boss's rare item sits within the range of
  gear the game already has, and most take a skill level to finish.
- **Specials are telegraphed.** Every boss special gives a warning, then a
  few ticks to step away, pray or bank what it targets.
- **Numbers are settings.** Drop rates and max hits are defaults a server owner
  can change, and every article gives the default.

## Playing it

Second Age needs Lost City's server with the plugin tooling from our engine,
then the plugins installed into it:

```sh
cd engine
npx tsx tools/plugins/Install.ts https://github.com/Zanaris-rs/04SecondAge
npx tsx tools/plugins/SyncPluginPacks.ts
npx tsx tools/plugins/VerifyPluginPacks.ts
npm run build
```

Add `--plugin <name>` to install just one. Each plugin can be switched off or
retuned in `plugins.json`. How plugins work, for anyone writing one, is in
[[Plugin API]].

## Still in progress

Second Age is a proof of concept that is still growing. [[Hot forging]] and
[[Necromancy]] are newer than the rest and not yet in the 04SecondAge
repository; numbers in their articles may change.
