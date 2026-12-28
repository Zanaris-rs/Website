#!/usr/bin/env bash
# Works out how to get around the game, for the routes on the world map:
#
#   public/worldnav/steps.bin   every step between two tiles, gzipped
#   public/worldnav/links.json  every ladder, ship, shortcut and teleport,
#                               with what each asks for and how long it takes
#
# Where it comes from:
#
#   Steps    the content's map files, put through the engine's own collision
#            (`src/engine/routefinder`) the way `GameMap` does when a world
#            starts. A step that needs a door opened is marked as one.
#   Links    the content's scripts. scripts/worldnav/runescript.ts runs the
#            handler of every loc and npc on the map for a player standing
#            beside it, and writes down where they end up, the ticks spent,
#            and the levels, quests and items the script checked.
#   Teleports  the same, for the spells and the jewellery.
#
# What a script turns on that can't be worked out is left out, not guessed.
#
#   CONTENT_DIR   default ../Content
#   ENGINE_DIR    default ../Engine-TS (no install needed)
#   REPORT        a file for the working: every link, and what can't be reached
#
# Re-run after a content bump and commit the output.
set -euo pipefail
cd "$(dirname "$0")/.."
command -v bun > /dev/null || { echo "needs bun" >&2; exit 1; }
exec bun scripts/worldnav/build.ts
