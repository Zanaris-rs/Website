---
title: Zanaris worlds
category: Zanaris worlds
world: zanaris
summary: The zanaris.rs worlds run Lost City's game untouched; what changed is around it.
---

```infobox
title: Zanaris worlds
## The game
Revision: 289 (early 2005)
Content: Lost City's, unmodified
Experience rate: 1x, as in 2005
Members: every account, free
## The worlds
Players per world: 30 at most
World hop: 45 seconds, as upstream
Accounts: [[Accounts and invites|invite only]]
```

The worlds at zanaris.rs are **Lost City, as Lost City ships it**. The game
content (every script, map, monster, drop table and quest) is the same files,
unmodified. The server engine is Lost City's too, with changes that are
almost all about what happens *around* play: accounts, reports, saves, and
what the website can read.

If something in game surprises you, it is Lost City's behaviour, and their
project is where to look it up. If something about your account, a report or
the website surprises you, it is probably ours, and this wiki explains it.

## What is the same

- Experience, combat, drops, timers, shops and quests.
- Free-to-play and members content. Every account is upgraded to members at
  login, free; there are no memberships to buy, and never will be.
- The 45-second wait between world hops.
- Idle logout, trading, and the 2005 economy.

## What is different

| Area | Lost City | Zanaris worlds |
| --- | --- | --- |
| Making an account | from the game's login screen | on the website, with an invite: see [[Accounts and invites]] |
| Players per world | up to 1000 | up to 30 |
| Report Abuse | sent to a logger, if one runs | saved, seen by staff, with evidence: see [[Reporting and moderation]] |
| Bans and mutes | in the database only | a notice in your Message Centre and a public record: see [[Reporting and moderation]] |
| Welcome screen messages | always 0 | your unread Message Centre count |
| Hiscores | written at a clean logout | also at every 15-minute autosave: see [[Hiscores and the Adventurer Log]] |
| Level-ups, quests, rare drops | written to a log, if one runs | kept for your [[Hiscores and the Adventurer Log|Adventurer Log]] |
| Chat logs | kept | deleted after an hour: see [[What we keep]] |

## Fixes we made

A few upstream bugs are fixed on our worlds:

- **Stuck "already logged in" after a restart.** A restarting world now keeps
  asking the login server to clear its old logins until it answers, so a
  restart no longer leaves you locked out.
- **Timezone-shifted timers.** The world-hop timer and ban expiry were read in
  the server's local time; they are read as UTC now.
- **"You beat f2p!" repeating.** The total level 1485 line no longer repeats
  on every later members level-up.

## Second Age is not here

None of the [[Second Age]] plugins run on the zanaris.rs worlds. Those worlds
stay true to Lost City.
