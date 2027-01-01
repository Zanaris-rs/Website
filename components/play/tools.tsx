"use client";

/* eslint-disable @next/next/no-img-element --
   Kit sprites and chatheads: pixel art at its exact size, a few hundred bytes
   each. `next/image` would re-encode and lazy-load them for nothing; the
   site’s own exemption (components/site/Tile.tsx) is for the same reason. */

import { useEffect, useRef, useState } from "react";

import ChatheadFace from "@/components/game/ChatheadFace";
import Clarifications, { type RulesLink } from "@/components/rules/Clarifications";
import { RANK_NAMES, type Rank } from "@/lib/clans/ranks";
import { displayName } from "@/lib/hiscores/format";
import type { PlayAccount } from "@/lib/play/account";
import { useModKey } from "@/lib/play/keys";
import { pagePath, pageTool, type ToolId } from "@/lib/play/tools";
import { ORIGINAL_RULES, ruleImage } from "@/lib/rules/original";
import { SITE_NAME } from "@/lib/site";
import { pingLabel, pingWorld, type WorldEntry } from "@/lib/worlds";
import { HOME_WORLD_ID, homeWorldNote, type KitHomeWorld } from "@/lib/play/kit";

import { ThemeSection } from "./Appearance";
import { Close, OpenExternal, Pause, Play, Plus, Reload } from "./Glyphs";
import type { AppearanceCtx } from "./useAppearance";
import type { Chat } from "./useChat";
import { formatClock, secondsLeft, type Timers } from "./useTimers";
import s from "./Play.module.css";

/** What a tool pane may ask of the window. */
export type PlayCtx = {
  /** Where a tool would open in this tab, in a few words (“new column”). */
  readonly hint: (tool: ToolId) => string;
  readonly account: PlayAccount | null;
  readonly invite: string | null;
  /** The game's tab name, when the game is running. */
  readonly gameTabName: string | null;
  /** Open a tool in this tab by the same rules as the bar, and say where it went. */
  open(tool: ToolId): void;
  openLogin(): void;
  openHelp(): void;
  openRules(): void;
  signOut(): void;
  readonly worlds: readonly WorldEntry[];
  readonly world: number;
  readonly gameRunning: boolean;
  /** `offline`: the world did not answer, so the confirm can say so. */
  switchWorld(id: number, offline?: boolean): void;
  /** Your home server, in Zanaris Kit: null while the kit hasn't said, absent in a browser (`lib/play/kit.ts`). */
  readonly homeWorld?: KitHomeWorld | null;
  /** Opens the kit's own Home server window, where its characters, commands and builds are. Kit only. */
  openHomeServer?(): void;
  /** Says something, briefly, in a note over the window. */
  say(text: React.ReactNode): void;
  readonly chat: Chat;
  readonly timers: Timers;
  readonly settings: Settings;
  setSettings(next: Partial<Settings>): void;
  /** Puts the window's arrangement back as it started (asks first); absent where there is none to reset. */
  resetLayout?(): void;
  /** The window's theme: what Settings' Theme section shows and changes. */
  readonly look: AppearanceCtx;
  /** Asks before a theme of the player's own is deleted, then deletes it. */
  confirmDeleteTheme(name: string, wearing: boolean, go: () => void): void;
};

export type Settings = {
  readonly world: number;
  readonly nick: string;
  readonly sound: boolean;
  /**
   * Where a link clicked in a pane opens: the pane showing that kind of place
   * if one is open, else that pane (`match`); always that pane, which moves on
   * and whose back arrow returns (`here`); or a new pane beside it (`pane`).
   */
  readonly linkTo: "match" | "here" | "pane";
};

// ---------------------------------------------------------------- You / Welcome

export function YouPane({ ctx }: { ctx: PlayCtx }) {
  const a = ctx.account;
  if (!a) return <WelcomePane ctx={ctx} />;
  const name = displayName(a.username);
  const lastSeen = a.onlineWorld > 0 ? `In the game now, on World ${a.onlineWorld}` : a.lastLogout ? `Last in the game ${when(a.lastLogout)}` : "Not in the game yet";
  return (
    <div className={s.col}>
      <div className={`${s.card} ${s.well}`}>
        <ChatheadFace look={a.look} size={64} label={`${name}'s chathead`} />
        <div className={s.col} style={{ gap: 2 }}>
          <span className={s.cardName}>{name}</span>
          <span className={s.dim}>
            {a.citizenNumber !== null ? `Citizen #${a.citizenNumber}` : "Citizen"}
            {a.members ? " · Member" : ""}
            {a.staff ? " · Staff" : ""}
          </span>
          <span className={s.small}>{lastSeen}</span>
        </div>
      </div>
      <dl className={s.facts}>
        <dt>Clan</dt>
        <dd>
          {a.clan ? (
            <button type="button" className={s.linkBtn} onClick={() => openPage(ctx, `/clan/${a.clan!.slug}`)}>
              {a.clan.name}
            </button>
          ) : (
            <span className={s.faint}>None</span>
          )}
          {a.clan ? <span className={s.dim}> · {RANK_NAMES[a.clan.rank as Rank] ?? a.clan.rank}</span> : null}
        </dd>
        <dt>Joined</dt>
        <dd>{a.registered ? day(a.registered) : <span className={s.faint}>Unknown</span>}</dd>
        {a.invitedBy ? (
          <>
            <dt>Invited by</dt>
            <dd>{displayName(a.invitedBy)}</dd>
          </>
        ) : null}
        {a.mutedUntil && new Date(a.mutedUntil) > new Date() ? (
          <>
            <dt>Muted</dt>
            <dd className={s.warn}>until {day(a.mutedUntil)}</dd>
          </>
        ) : null}
      </dl>
      <div className={s.items + " " + s.well}>
        <PaneLink ctx={ctx} path="/messages" label="Messages" note={a.unread ? `${a.unread} unread` : a.unread === 0 ? "none unread" : ""} />
        {a.invitesEnabled ? (
          <PaneLink ctx={ctx} path="/account/invites" label="Invite a friend" note={a.liveInvites ? `${a.liveInvites} link${a.liveInvites === 1 ? "" : "s"} ready` : ""} />
        ) : null}
        <PaneLink ctx={ctx} path={`/adventurer/${a.username}`} label="Your Adventurer Log" note="" />
        <PaneLink ctx={ctx} path="/account/records" label="Records" note="timed XP runs" />
        <PaneLink ctx={ctx} path="/account" label="Account settings" note="password, email" />
      </div>
      <div className={s.well} style={{ padding: 8 }}>
        {a.onlineWorld > 0 ? (
          <p className={`${s.p} ${s.small}`}>
            <b className={s.good}>✓ In the game</b> as <b>{name}</b>, on World {a.onlineWorld}.
            {ctx.gameRunning && a.onlineWorld !== ctx.world ? <> This window’s game is on World {ctx.world}, so that’s another tab or device.</> : null}
          </p>
        ) : (
          <p className={`${s.p} ${s.small}`}>
            <b>To play:</b> on the game screen choose <b>Existing User</b> and log in as <b>{name}</b> with the same password. The game logs in on its own screen; this pane ticks when it has.
          </p>
        )}
      </div>
      <div className={s.row}>
        <button type="button" className={`${s.btn} ${s.btnQuiet}`} onClick={ctx.signOut}>
          Sign out of the website
        </button>
      </div>
    </div>
  );
}

function PaneLink({ ctx, path, label, note }: { ctx: PlayCtx; path: string; label: string; note: string }) {
  return (
    <button type="button" className={s.row} style={{ width: "100%", textAlign: "left" }} onClick={() => openPage(ctx, path)}>
      <span className={s.linkBtn}>{label}</span>
      {note ? <span className={s.dim}>{note}</span> : null}
      <span className={`${s.faint} ${s.small}`} style={{ marginLeft: "auto", whiteSpace: "nowrap" }}>
        {ctx.hint(`page:${path}` as ToolId)}
      </span>
    </button>
  );
}

function openPage(ctx: PlayCtx, path: string) {
  const tool = pageTool(path);
  if (tool) ctx.open(tool);
}

/**
 * An invite opens in a new browser tab, not a pane: the invite page refuses to
 * show itself inside a frame (so another site cannot embed it), and making an
 * account is a page of its own. This window notices the new sign-in when you
 * come back to it.
 */
function openInviteTab(ctx: PlayCtx, code: string) {
  window.open(`/join/${encodeURIComponent(code)}`, "_blank", "noopener");
  ctx.say("Your invite opened in a new browser tab. Come back to this one when your account is made: the game stays open here.");
}

/** A pasted invite: the code alone, or a link ending in /join/<code>. Anything else is refused. */
function inviteCode(text: string): string | null {
  const t = text.trim();
  return (/\/join\/([A-Za-z0-9_-]{6,64})\/?(?:[?#].*)?$/.exec(t) ?? /^([A-Za-z0-9_-]{6,64})$/.exec(t))?.[1] ?? null;
}

function WelcomePane({ ctx }: { ctx: PlayCtx }) {
  const [code, setCode] = useState(ctx.invite ?? "");
  const [bad, setBad] = useState(false);

  function openInvite(event: React.FormEvent) {
    event.preventDefault();
    const found = inviteCode(code);
    if (!found) {
      setBad(true);
      return;
    }
    setBad(false);
    openInviteTab(ctx, found);
  }

  return (
    <div className={s.col}>
      <h2 className={s.h3} style={{ fontSize: 20 }}>
        Welcome to the 2004 server
      </h2>
      <p className={s.p}>
        RuneScape as it was in 2004, free, in your browser.{" "}
        {ctx.gameTabName ? <>The game is open in the <b>{ctx.gameTabName}</b> tab.</> : null}
      </p>
      <p className={`${s.p} ${s.small} ${s.dim}`}>One name and password, used in two places:</p>
      <ol className={s.steps}>
        <li>
          <b>In the game.</b> On the game screen choose <b>Existing User</b>. That’s all you need to play.
        </li>
        <li>
          <b>In this window.</b> Log in here too and your Adventurer Log, clan and messages open beside the game, and chat knows your name.
          <div className={s.row} style={{ marginTop: 6 }}>
            <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={ctx.openLogin}>
              Log in
            </button>
          </div>
        </li>
      </ol>
      {ctx.invite ? (
        <div className={s.well} style={{ padding: 10 }}>
          <p className={s.p}>
            <b className={s.good}>You have an invite.</b> Open it to make your account.
          </p>
          <div className={s.row} style={{ marginTop: 8 }}>
            <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={() => openInviteTab(ctx, ctx.invite!)}>
              Open my invite <OpenExternal size={16} />
            </button>
          </div>
          <p className={`${s.p} ${s.small} ${s.dim}`} style={{ marginTop: 6 }}>
            Opens in a new browser tab. Come back here when your account is made: the game stays open.
          </p>
        </div>
      ) : null}
      <form className={`${s.well} ${s.col}`} style={{ padding: 10 }} onSubmit={openInvite}>
        <h3 className={s.h3}>No account yet?</h3>
        <p className={`${s.p} ${s.small} ${s.dim}`}>Accounts are by invite. Paste the link a friend sent you; it opens in a new browser tab. <b>New User</b> on the game screen doesn’t make accounts here.</p>
        <div className={s.row}>
          <input
            className={s.input}
            placeholder="https://zanaris.rs/join/…"
            aria-label="Invite link or code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" className={s.btn}>
            Open <OpenExternal size={16} />
          </button>
        </div>
        {bad ? <p className={s.err}>That doesn’t look like an invite. Paste the whole link (it ends in /join/ and a code) or just the code.</p> : null}
      </form>
      <p className={`${s.p} ${s.small} ${s.faint}`}>
        <button type="button" className={s.linkBtn} onClick={ctx.openRules}>
          Rules
        </button>{" "}
        ·{" "}
        <button type="button" className={s.linkBtn} onClick={ctx.openHelp}>
          How this window works
        </button>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- Chat

const NICK_COLOURS = [s.nk0, s.nk1, s.nk2, s.nk3, s.nk4];

function nickClass(nick: string, me: string | null): string {
  if (me && nick.toLowerCase() === me.toLowerCase()) return s.nkMe;
  let h = 0;
  for (const c of nick) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return NICK_COLOURS[h % NICK_COLOURS.length];
}

export function ChatPane({ ctx }: { ctx: PlayCtx }) {
  const chat = ctx.chat;
  // Until one is typed it is your own name, which logging in brings.
  const [typed, setNick] = useState<string | null>(ctx.settings.nick || null);
  const nick = typed ?? (ctx.account ? displayName(ctx.account.username) : "");
  const [text, setText] = useState("");
  const logRef = useRef<HTMLDivElement>(null);
  const lines = chat.lines[chat.room] ?? [];

  useEffect(() => {
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [lines.length, chat.room]);

  if (chat.status !== "connected") {
    return (
      <div className={s.pb}>
        <div className={s.col} style={{ maxWidth: 420 }}>
          <p className={s.p}>
            Talk with other players in the community’s chat channels: {chat.rooms.join(", ")}.{" "}
            {chat.mode === "demo" ? (
              <span className={s.warn}>This copy runs a demo room: nothing you write leaves the browser.</span>
            ) : (
              <span className={s.dim}>It’s public: anyone in a channel sees what you write there.</span>
            )}
          </p>
          <form
            className={s.row}
            onSubmit={(e) => {
              e.preventDefault();
              ctx.setSettings({ nick });
              chat.connect(nick);
            }}
          >
            <input className={s.input} aria-label="Your chat name" placeholder="Your chat name" value={nick} maxLength={30} onChange={(e) => setNick(e.target.value)} />
            <button type="submit" className={s.btn} disabled={chat.status === "connecting"}>
              {chat.status === "connecting" ? "Connecting…" : "Join chat"}
            </button>
          </form>
          {chat.error ? <p className={s.err}>{chat.error}</p> : null}
          {!ctx.account && !typed ? (
            <p className={`${s.p} ${s.small} ${s.faint}`}>
              <button type="button" className={s.linkBtn} onClick={ctx.openLogin}>
                Log in to Zanaris
              </button>{" "}
              and your own name goes here. Or pick any name for chat.
            </p>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className={s.pbFlush}>
      <div className={s.rooms} role="tablist" aria-label="Chat channels">
        {chat.rooms.map((room) => (
          <button
            key={room}
            type="button"
            role="tab"
            aria-selected={room === chat.room}
            className={`${s.room} ${chat.unread[room] ? s.roomUnread : ""}`}
            onClick={() => chat.pick(room)}
          >
            {room}
            {chat.unread[room] ? <span>({chat.unread[room]})</span> : null}
          </button>
        ))}
        <span className={s.psp} />
        <button type="button" className={`${s.room}`} onClick={chat.disconnect} title="Leave chat">
          Leave
        </button>
      </div>
      <div className={`${s.log} ${s.well}`} ref={logRef} aria-live="polite">
        {lines.length === 0 ? <p className={s.logSys}>Nothing said in {chat.room} yet.</p> : null}
        {lines.map((l) => (
          <p key={l.id} className={l.kind === "system" ? s.logSys : undefined}>
            <span className={s.logTime}>{new Date(l.at).toTimeString().slice(0, 5)}</span>
            {l.kind === "system" ? (
              l.text
            ) : l.kind === "action" ? (
              <>
                <span className={nickClass(l.from, chat.nick)}>* {l.from}</span> {l.text}
              </>
            ) : (
              <>
                <span className={nickClass(l.from, chat.nick)}>{l.from}:</span> {l.text}
              </>
            )}
          </p>
        ))}
      </div>
      <form
        className={s.say}
        onSubmit={(e) => {
          e.preventDefault();
          chat.say(text);
          setText("");
        }}
      >
        <input className={s.input} aria-label={`Say something in ${chat.room}`} placeholder={`Say something in ${chat.room} as ${chat.nick}`} value={text} maxLength={400} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className={s.btn}>
          Say
        </button>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- Worlds

export function WorldsPane({ ctx }: { ctx: PlayCtx }) {
  const [counts, setCounts] = useState<Record<number, number | null>>({});
  const [pings, setPings] = useState<Record<number, number | null>>({});

  useEffect(() => {
    let live = true;
    async function poll() {
      const next: Record<number, number | null> = {};
      const nextPing: Record<number, number | null> = {};
      await Promise.all(
        // The home server is asked through the kit, not over the web.
        ctx.worlds.filter((w) => w.id !== HOME_WORLD_ID).map(async (w) => {
          try {
            const r = await fetch(`${w.url.replace(/\/+$/, "")}/world.json`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
            const body = (await r.json()) as { players?: unknown };
            next[w.id] = typeof body.players === "number" ? body.players : null;
          } catch {
            next[w.id] = null;
          }
          // After the count, so the connection is open and only the round trip is timed.
          nextPing[w.id] = next[w.id] === null ? null : await pingWorld(w.url);
        }),
      );
      if (live) {
        setCounts(next);
        setPings(nextPing);
      }
    }
    void poll();
    const timer = window.setInterval(poll, 30000);
    return () => {
      live = false;
      window.clearInterval(timer);
    };
  }, [ctx.worlds]);

  if (ctx.worlds.length === 0) return <p className={s.p}>No worlds are listed right now.</p>;

  return (
    <div className={s.col}>
      <div className={`${s.items} ${s.well}`}>
        {ctx.worlds.map((w) => {
          const here = w.id === ctx.world;
          const count = counts[w.id];
          if (w.id === HOME_WORLD_ID) {
            return (
              <div key={w.id} className={s.row}>
                <div className={s.col} style={{ gap: 0 }}>
                  <b>{w.name}</b>
                  <span className={`${s.small} ${s.dim}`}>
                    {w.region} · {homeWorldNote(ctx.homeWorld ?? null)}
                  </span>
                  {ctx.openHomeServer ? (
                    <button type="button" className={`${s.btnQuietLink} ${s.small}`} style={{ alignSelf: "flex-start", textAlign: "left" }} onClick={() => ctx.openHomeServer?.()}>
                      Characters, commands and builds…
                    </button>
                  ) : null}
                </div>
                <span className={s.psp} />
                {here ? (
                  <span className={s.good}>{ctx.gameRunning ? "Your game is here" : "Opens here"}</span>
                ) : (
                  <button type="button" className={s.btn} onClick={() => ctx.switchWorld(w.id)}>
                    Switch
                  </button>
                )}
              </div>
            );
          }
          return (
            <div key={w.id} className={s.row}>
              <div className={s.col} style={{ gap: 0 }}>
                <b>{w.name}</b>
                <span className={`${s.small} ${s.dim}`}>
                  {w.region} · {w.members ? "Members" : "Free"} ·{" "}
                  {count === undefined ? "…" : count === null ? <span className={s.warn}>offline</span> : `${count} playing`}
                  {typeof pings[w.id] === "number" ? ` · ${pingLabel(pings[w.id])}` : null}
                </span>
              </div>
              <span className={s.psp} />
              {here ? (
                <span className={s.good}>{ctx.gameRunning ? "Your game is here" : "Opens here"}</span>
              ) : (
                <button type="button" className={s.btn} onClick={() => ctx.switchWorld(w.id, count === null)}>
                  Switch
                </button>
              )}
            </div>
          );
        })}
      </div>
      {/* Only worth saying when there is a world to switch to. */}
      {ctx.worlds.length > 1 ? <p className={`${s.p} ${s.small} ${s.faint}`}>Switching world reloads the game, so it asks first.</p> : null}
    </div>
  );
}

// ---------------------------------------------------------------- Timers

const PRESETS: readonly [string, number][] = [
  ["1 min", 60],
  ["5 min", 300],
  ["10 min", 600],
  ["30 min", 1800],
];

export function TimersPane({ ctx }: { ctx: PlayCtx }) {
  const t = ctx.timers;
  const [name, setName] = useState("");
  const [minutes, setMinutes] = useState("5");
  const [error, setError] = useState<string | null>(null);

  return (
    <div className={s.col}>
      <div className={`${s.well}`}>
        {t.timers.length === 0 ? <p className={`${s.p} ${s.dim}`} style={{ padding: 10 }}>No timers. Start one below; it keeps running when this pane is closed.</p> : null}
        {t.timers.map((timer) => {
          const left = secondsLeft(timer, t.now);
          return (
            <div key={timer.id} className={s.timer}>
              <span className={`${s.clock} ${timer.done ? s.clockAlarm : ""}`}>{formatClock(left)}</span>
              <span style={{ flex: 1, minWidth: 0 }}>
                {timer.name}
                {timer.done ? <span className={s.warn}> · done</span> : timer.endsAt === null ? <span className={s.faint}> · paused</span> : null}
              </span>
              <button type="button" className={s.pbtn} onClick={() => t.toggle(timer.id)} aria-label={timer.endsAt === null ? `Start ${timer.name}` : `Pause ${timer.name}`}>
                {timer.endsAt === null ? <Play /> : <Pause />}
              </button>
              <button type="button" className={s.pbtn} onClick={() => t.reset(timer.id)} aria-label={`Reset ${timer.name}`} title="Reset">
                <Reload />
              </button>
              <button type="button" className={s.pbtn} onClick={() => t.remove(timer.id)} aria-label={`Delete ${timer.name}`} title="Delete">
                <Close />
              </button>
            </div>
          );
        })}
      </div>
      <form
        className={s.row}
        onSubmit={(e) => {
          e.preventDefault();
          const m = Number(minutes);
          if (!Number.isFinite(m) || m <= 0) return setError("Minutes must be more than 0.");
          if (m > 24 * 60) return setError("A timer can run for up to 24 hours (1440 minutes).");
          if (t.timers.length >= 12) return setError("That’s 12 timers, the most there can be. Delete one first.");
          setError(null);
          t.add(name || `${m} min`, m * 60);
          setName("");
        }}
      >
        <input className={s.input} aria-label="Timer name" placeholder="Name (e.g. Logs)" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
        <input className={s.input} style={{ width: 84 }} aria-label="Minutes" type="number" min="0.1" step="any" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        <span className={s.dim}>min</span>
        <button type="submit" className={s.btn}>
          Start
        </button>
      </form>
      {error ? <p className={s.err}>{error}</p> : null}
      <div className={s.row}>
        {PRESETS.map(([label, secs]) => (
          <button
            key={label}
            type="button"
            className={`${s.btn} ${s.btnQuiet}`}
            onClick={() => {
              if (t.timers.length >= 12) return setError("That’s 12 timers, the most there can be. Delete one first.");
              t.add(label, secs);
            }}
          >
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Pages

export function pathFor(tool: ToolId): string | null {
  return pagePath(tool);
}

// ---------------------------------------------------------------- Help

/**
 * A sheet over the whole window, for reading rather than doing: Help and the
 * Rules. It covers the game while it's up and never touches it; ×, Escape or a
 * click outside it closes it.
 */
export function Sheet({ title, onClose, wide, head, children }: { title: string; onClose(): void; wide?: boolean; head?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={s.scrim} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`${s.dialog} ${s.helpSheet} ${wide ? s.sheetWide : ""}`} role="dialog" aria-modal="true" aria-label={title}>
        <header className={s.dialogHead}>
          <h2>{title}</h2>
          {head}
          <button type="button" className={s.iconBtn} autoFocus onClick={onClose} title="Close (Esc)" aria-label="Close">
            <Close />
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** The Rules: what they mean here, and the twelve from 2004, in one sheet. */
export function RulesOverlay({ onClose, openPage }: { onClose(): void; openPage(path: string): void }) {
  const [view, setView] = useState<"here" | "original">("here");
  const link: RulesLink = (href, text, tone) => {
    const cls = tone === "red" ? s.rulesRedLink : s.linkBtn;
    if (href === "/rules/original") {
      return (
        <button type="button" className={cls} onClick={() => setView("original")}>
          {text}
        </button>
      );
    }
    if (pageTool(href)) {
      return (
        <button type="button" className={cls} onClick={() => { onClose(); openPage(href); }} title="Opens in a pane">
          {text}
        </button>
      );
    }
    return (
      <a href={href} className={cls} target="_blank" rel="noopener" title="Opens in a new browser tab">
        {text}
      </a>
    );
  };
  return (
    <Sheet
      title="Rules"
      wide
      onClose={onClose}
      head={
        <div className={s.seg} role="tablist" aria-label="Which rules">
          <button type="button" role="tab" aria-selected={view === "here"} onClick={() => setView("here")}>
            On {SITE_NAME}
          </button>
          <button type="button" role="tab" aria-selected={view === "original"} onClick={() => setView("original")}>
            The twelve rules
          </button>
        </div>
      }
    >
      <div className={`${s.dialogBody} ${s.rules}`}>
        {view === "here" ? (
          <Clarifications link={link} />
        ) : (
          <>
            <p>
              To keep the game enjoyable for everyone there are <b>twelve</b> rules you must observe. We won’t tolerate disruptive players, and if you break our rules you will be <b>banned</b>.
            </p>
            <ol className={s.ruleList}>
              {ORIGINAL_RULES.map((rule) => (
                <li key={rule.n}>
                  <img src={ruleImage(rule)} alt="" width={100} height={75} />
                  <div>
                    <b>
                      Rule {rule.n}. {rule.caption}
                    </b>
                    {rule.text.map((paragraph, i) => (
                      <p key={i}>{paragraph}</p>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </Sheet>
  );
}

/** How the window works. */
export function HelpOverlay({ onClose, resetLayout }: { onClose(): void; resetLayout(): void }) {
  const mod = useModKey();
  return (
    <Sheet title="How this window works" onClose={onClose}>
        <div className={`${s.dialogBody} ${s.help}`}>
          <ol>
            <li>
              <b>Your game keeps running while you do anything else here.</b> Nothing you open, move or resize can close it or take its place. It stops only when you close it, close the tab it’s in, or switch world, and each of those asks first.
            </li>
            <li>
              <b>The list on the left holds everything you can open</b>: your own things, the community, the game and its helpers. Point at one to see where it would open (a dashed box); click to open it in a pane of its own. A lit one is already open: clicking it shows it. Fold the list to icons with the arrow at its top.
            </li>
            <li>
              <b>The bar along the top</b>: the Zanaris menu, your tabs, <span className={s.kbd}><Plus size={14} /></span> for a new tab, and you (or <span className={s.kbd}>Log in</span>). <span className={s.kbd}>{mod} K</span> goes to anything: a place, a player, a clan. <span className={s.kbd}>?</span> lists every shortcut.
            </li>
            <li>
              <b>Drag a pane by its title</b> onto another pane: drop on an edge to put it beside that one, in the middle to swap the two. <b>Drag the gap between two panes</b> to resize them; double-click a gap to make them even.
            </li>
            <li>
              <b>Right-click anything for every choice</b>: a link or a list entry (here, a new pane, a new tab, copy it), a pane’s title (fill the tab, split, reset sizes, move it to a tab), a tab (duplicate, close others, reopen one you closed), a back arrow (every step that pane has been). Double-click a pane’s title to fill the tab with it.
            </li>
            <li>
              <b>A link inside a pane moves that pane on.</b> Its back and forward arrows step in that pane alone. Shift-click or middle-click opens a new pane instead, {mod}-click a new tab; Settings can make every link open a new pane. A link to another site opens a new browser tab.
            </li>
            <li>
              <b>Tabs are arrangements you keep.</b> The green dot marks your game’s tab. You can move the game into any tab without restarting it. Right-click a tab to rename it or save it as a layout.
            </li>
            <li>
              <b>Two sign-ins.</b> The game has its own login screen (choose Existing User). <span className={s.kbd}>Log in</span> at the top right signs you in to the website, for messages, invites and your log.
            </li>
          </ol>
          <p className={`${s.p} ${s.small} ${s.faint}`}>
            Your tabs are kept in this browser.{" "}
            <button
              type="button"
              className={s.linkBtn}
              onClick={() => {
                onClose();
                resetLayout();
              }}
            >
              Reset the layout
            </button>{" "}
            (asks first; the game keeps running).
          </p>
        </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------- Settings

export function SettingsPane({ ctx }: { ctx: PlayCtx }) {
  const st = ctx.settings;
  const mod = useModKey();
  // The editor takes the whole pane while it is open, as it takes the kit's Appearance section.
  if (ctx.look.editing) return <ThemeSection look={ctx.look} onDelete={ctx.confirmDeleteTheme} />;
  return (
    <div className={s.col}>
      <ThemeSection look={ctx.look} onDelete={ctx.confirmDeleteTheme} />
      <h3 className={s.h3}>The window</h3>
      <label className={s.lbl}>
        World the game opens on
        <select
          className={s.input}
          value={st.world}
          onChange={(e) => {
            const id = Number(e.target.value);
            if (ctx.gameRunning) ctx.switchWorld(id);
            else ctx.setSettings({ world: id });
          }}
        >
          {ctx.worlds.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name} ({w.region})
            </option>
          ))}
        </select>
      </label>
      <label className={s.lbl}>
        Chat name
        <input className={s.input} value={st.nick} maxLength={30} placeholder={ctx.account ? displayName(ctx.account.username) : "Your chat name"} onChange={(e) => ctx.setSettings({ nick: e.target.value })} />
      </label>
      <label className={s.row}>
        <input type="checkbox" checked={st.sound} onChange={(e) => ctx.setSettings({ sound: e.target.checked })} />
        Beep when a timer finishes
      </label>
      <label className={s.lbl}>
        A link clicked in a pane opens
        <select className={s.input} value={st.linkTo} onChange={(e) => ctx.setSettings({ linkTo: e.target.value === "pane" ? "pane" : e.target.value === "here" ? "here" : "match" })}>
          <option value="match">in the pane already showing that kind of place, else that pane</option>
          <option value="here">in that pane (its back arrow returns)</option>
          <option value="pane">in a new pane beside it</option>
        </select>
      </label>
      <p className={`${s.p} ${s.small} ${s.dim}`}>
        Either way: Shift-click or middle-click opens a new pane, {mod}-click a new tab, and right-click asks.
      </p>
      <div className={s.well} style={{ padding: 8 }}>
        <p className={`${s.p} ${s.small} ${s.dim}`}>
          Closing the game always asks first. That one is not a setting.
        </p>
      </div>
      {ctx.resetLayout ? (
        <div className={s.row}>
          <button type="button" className={`${s.btn} ${s.btnQuiet}`} onClick={ctx.resetLayout}>
            Reset tabs and layout…
          </button>
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- dates

function day(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function when(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms)) return "";
  const m = Math.round(ms / 60000);
  if (m < 2) return "just now";
  if (m < 60) return `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 36) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} days ago`;
}
