---
title: Plugin API
category: Second Age
world: second-age
summary: How a Second Age plugin is built, what each API version added, and its limits.
---

```infobox
title: Plugin API
Current version: 1.6
Versioning: semver; 1.x stays compatible
Written in: configs, RuneScript, TypeScript
Upstream files touched: marked hook lines only
```

The plugin API is the contract between our engine and a [[Second Age]]
plugin. It is written so that a server with **no plugins behaves exactly like
Lost City**: plugin code lives in its own files, and Lost City's files gain
only short, marked hook lines, which a check confirms are all present and
change nothing else.

## A plugin

```
plugins/<name>/
    plugin.json      identity, target revision and API, settings, spawns, assets
    plugin.pack      the ids it needs, by name
    configs/         npcs, objects, scenery, ...
    scripts/         RuneScript triggers and behaviour
```

- **No ids.** A plugin names what it needs and the installing server gives it
  ids from a reserved range, then pins them, so an id in a player's save never
  moves.
- **No extracted game assets.** A model from another revision is declared, and
  the installer copies it from your own content checkout. A model the authors
  made themselves ships with the plugin.
- **A target revision and API.** A plugin says it is for revision 289 and which
  API range it needs, and a server outside that range refuses it.
- **Settings and spawns.** The numbers a server owner may want to tune, and
  where its monsters stand, are declared, not hardcoded.

## Versions

| Version | Added |
| --- | --- |
| 1.0 | versions, settings, declared npc spawns, content hooks (login, logout, npc death), engine plugins |
| 1.1 | changing upstream content: script overrides pinned to a hash of the original, config patches, scenery spawns |
| 1.2 | worn items and heads from other revisions, relabelled onto this revision's skeleton |
| 1.3 | new map squares, map patches, and models the authors made |
| 1.4 | plugin sprites, interface overrides and new interfaces |
| 1.5 | plugin inventories, for items a plugin holds for a player |
| 1.6 | followers: npcs that walk beside a player, run to keep up and find a free square |

A change to upstream content never happens blindly. A script override names a
hash of the upstream script it replaces, and a config patch lists the exact
lines it changes; if upstream changes them, verification fails rather than
overriding code nobody has read.

## Limits

- An npc imported from another revision still needs re-rigging by hand; only
  the player's body and dialogue heads are relabelled automatically.
- Revision 289 has room for only a few hundred new npc types in total, shared
  by every plugin on a server.
- Plugin scenery is not drawn on the minimap, because the client draws its map
  icons from its own copy of the map.
- New animation frames aren't supported.

The full specification is `PLUGIN_API.md` in the engine repository.
