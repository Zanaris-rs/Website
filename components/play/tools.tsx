"use client";

/* eslint-disable @next/next/no-img-element --
   Kit sprites and chatheads: pixel art at its exact size, a few hundred bytes
   each. `next/image` would re-encode and lazy-load them for nothing; the
   site’s own exemption (components/site/Tile.tsx) is for the same reason. */

import { useEffect, useRef, useState } from "react";

import ChatheadFace from "@/components/game/ChatheadFace";
import { RANK_NAMES, type Rank } from "@/lib/clans/ranks";
import { CATEGORIES } from "@/lib/hiscores/categories";
import { displayName, formatNumber } from "@/lib/hiscores/format";
import type { PlayAccount } from "@/lib/play/account";
import { pagePath, pageTool, type ToolId } from "@/lib/play/layout";
import { skillIconSrc, statOfCategory } from "@/lib/skills/icons";
import type { WorldEntry } from "@/lib/worlds";

import type { Chat } from "./useChat";
import { formatClock, secondsLeft, type Timers } from "./useTimers";
import s from "./Play.module.css";

/** What a tool pane may ask of the window. */
export type PlayCtx = {
  readonly account: PlayAccount | null;
  readonly invite: string | null;
  /** Open a tool in this tab by the same rules as the bar, and say where it went. */
  open(tool: ToolId): void;
  openLogin(): void;
  signOut(): void;
  readonly worlds: readonly WorldEntry[];
  readonly world: number;
  readonly gameRunning: boolean;
  switchWorld(id: number): void;
  readonly news: readonly NewsItem[];
  readonly chat: Chat;
  readonly timers: Timers;
  readonly settings: Settings;
  setSettings(next: Partial<Settings>): void;
  resetLayout(): void;
};

export type NewsItem = { readonly slug: string; readonly title: string; readonly date: string; readonly category: string };

export type Settings = {
  readonly world: number;
  readonly nick: string;
  readonly sound: boolean;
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
        <PaneLink ctx={ctx} path="/account/records" label="Records" note="" />
        <PaneLink ctx={ctx} path="/account" label="Account settings" note="password, email" />
      </div>
      <p className={`${s.p} ${s.small} ${s.faint}`}>
        This is your website account. The game signs in on its own screen, so being signed in here does not log you into the game.
      </p>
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
      <span className={`${s.faint} ${s.small}`} style={{ marginLeft: "auto" }}>
        opens a pane
      </span>
    </button>
  );
}

function openPage(ctx: PlayCtx, path: string) {
  const tool = pageTool(path);
  if (tool) ctx.open(tool);
}

function WelcomePane({ ctx }: { ctx: PlayCtx }) {
  const [code, setCode] = useState(ctx.invite ?? "");
  const [bad, setBad] = useState(false);

  function openInvite(event: React.FormEvent) {
    event.preventDefault();
    const found = /([A-Za-z0-9_-]{6,64})\/?\s*$/.exec(code.trim());
    if (!found) {
      setBad(true);
      return;
    }
    setBad(false);
    openPage(ctx, `/join/${found[1]}`);
  }

  return (
    <div className={s.col}>
      <h2 className={s.h3} style={{ fontSize: 20 }}>
        Welcome to the 2004 server
      </h2>
      <p className={s.p}>
        RuneScape as it was in 2004, free, in your browser. The game is on the left: press <b>Play</b> on its title screen when you have an account.
      </p>
      {ctx.invite ? (
        <div className={s.well} style={{ padding: 10 }}>
          <p className={s.p}>
            <b className={s.good}>You have an invite.</b> Open it to make your account.
          </p>
          <div className={s.row} style={{ marginTop: 8 }}>
            <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={() => openPage(ctx, `/join/${ctx.invite}`)}>
              Open my invite
            </button>
          </div>
        </div>
      ) : null}
      <div className={s.well} style={{ padding: 10 }}>
        <h3 className={s.h3}>Already have an account?</h3>
        <p className={`${s.p} ${s.small} ${s.dim}`} style={{ margin: "4px 0 8px" }}>
          Logging in here shows your messages, invites and Adventurer Log. The game asks for your password on its own.
        </p>
        <button type="button" className={`${s.btn} ${s.btnRed}`} onClick={ctx.openLogin}>
          Log in
        </button>
      </div>
      <form className={`${s.well} ${s.col}`} style={{ padding: 10 }} onSubmit={openInvite}>
        <h3 className={s.h3}>New here?</h3>
        <p className={`${s.p} ${s.small} ${s.dim}`}>Accounts are by invite. Paste the link a friend sent you.</p>
        <div className={s.row}>
          <input
            className={s.input}
            placeholder="https://zanaris.rs/join/…"
            aria-label="Invite link or code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <button type="submit" className={s.btn}>
            Open
          </button>
        </div>
        {bad ? <p className={s.err}>That does not look like an invite link.</p> : null}
      </form>
      <p className={`${s.p} ${s.small} ${s.faint}`}>
        <button type="button" className={s.linkBtn} onClick={() => openPage(ctx, "/rules")}>
          Rules
        </button>{" "}
        ·{" "}
        <button type="button" className={s.linkBtn} onClick={() => ctx.open("help")}>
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
  const [nick, setNick] = useState(ctx.settings.nick || (ctx.account ? displayName(ctx.account.username) : ""));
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
            Chat is the community’s IRC: {chat.rooms.join(", ")} on SwiftIRC.{" "}
            {chat.mode === "demo" ? (
              <span className={s.warn}>This copy runs a demo room: nothing you write leaves the browser.</span>
            ) : (
              <span className={s.dim}>Anyone in a channel sees what you write there.</span>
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

// ---------------------------------------------------------------- Hiscores

type Skill = { category: number; rank: number; level: number; xp: number };

export function HiscoresPane({ ctx }: { ctx: PlayCtx }) {
  const mine = ctx.account?.username ?? "";
  const [name, setName] = useState(mine);
  const [shown, setShown] = useState<string | null>(null);
  const [state, setState] = useState<{ kind: "idle" } | { kind: "loading" } | { kind: "ok"; name: string; skills: Skill[] } | { kind: "error"; text: string }>({ kind: "idle" });

  async function look(who: string) {
    const wanted = who.trim();
    if (!wanted) return;
    setShown(wanted);
    setState({ kind: "loading" });
    try {
      const response = await fetch(`/api/hiscores/player/${encodeURIComponent(wanted)}`);
      if (response.status === 404) {
        setState({ kind: "error", text: `No player called ${wanted} is on the hiscores yet.` });
        return;
      }
      if (!response.ok) {
        setState({ kind: "error", text: "The hiscores are unavailable right now." });
        return;
      }
      const body = (await response.json()) as { name: string; skills: Skill[] };
      setState({ kind: "ok", name: body.name, skills: body.skills });
    } catch {
      setState({ kind: "error", text: "The hiscores are unavailable right now." });
    }
  }

  // Signed in, the pane opens on your own levels.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (mine) void look(mine);
  }, [mine]);

  return (
    <div className={s.col}>
      <form
        className={s.row}
        onSubmit={(e) => {
          e.preventDefault();
          void look(name);
        }}
      >
        <input className={s.input} aria-label="Player name" placeholder="Player name" value={name} maxLength={12} onChange={(e) => setName(e.target.value)} />
        <button type="submit" className={s.btn}>
          Look up
        </button>
      </form>
      {state.kind === "idle" ? (
        <p className={`${s.p} ${s.dim}`}>
          Type a name to see their levels.{" "}
          {!ctx.account ? (
            <>
              <button type="button" className={s.linkBtn} onClick={ctx.openLogin}>
                Log in
              </button>{" "}
              to see your own here first.
            </>
          ) : null}
        </p>
      ) : null}
      {state.kind === "loading" ? <p className={`${s.p} ${s.dim}`}>Looking up {shown}…</p> : null}
      {state.kind === "error" ? <p className={`${s.p} ${s.warn}`}>{state.text}</p> : null}
      {state.kind === "ok" ? (
        <>
          <h3 className={s.h3}>{state.name}</h3>
          <div className={s.well}>
            <table className={s.table}>
              <thead>
                <tr>
                  <th>Skill</th>
                  <th className={s.r}>Level</th>
                  <th className={s.r}>XP</th>
                  <th className={s.r}>Rank</th>
                </tr>
              </thead>
              <tbody>
                {state.skills.map((k) => {
                  const stat = statOfCategory(k.category);
                  const icon = stat === null ? null : skillIconSrc(stat);
                  return (
                    <tr key={k.category}>
                      <td>
                        {icon ? <img className={s.skillIcon} src={icon} alt="" /> : null}
                        {CATEGORIES.find((c) => c.id === k.category)?.name ?? "?"}
                      </td>
                      <td className={s.r}>{k.level}</td>
                      <td className={s.r}>{formatNumber(k.xp)}</td>
                      <td className={s.r}>{formatNumber(k.rank)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
      <p className={`${s.p} ${s.small}`}>
        <button type="button" className={s.linkBtn} onClick={() => openPage(ctx, "/hiscores")}>
          Full hiscores tables
        </button>{" "}
        <span className={s.faint}>(opens a pane)</span>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- Worlds

export function WorldsPane({ ctx }: { ctx: PlayCtx }) {
  const [counts, setCounts] = useState<Record<number, number | null>>({});

  useEffect(() => {
    let live = true;
    async function poll() {
      const next: Record<number, number | null> = {};
      await Promise.all(
        ctx.worlds.map(async (w) => {
          try {
            const r = await fetch(`${w.url.replace(/\/+$/, "")}/world.json`, { cache: "no-store", signal: AbortSignal.timeout(5000) });
            const body = (await r.json()) as { players?: unknown };
            next[w.id] = typeof body.players === "number" ? body.players : null;
          } catch {
            next[w.id] = null;
          }
        }),
      );
      if (live) setCounts(next);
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
          return (
            <div key={w.id} className={s.row}>
              <div className={s.col} style={{ gap: 0 }}>
                <b>{w.name}</b>
                <span className={`${s.small} ${s.dim}`}>
                  {w.region} · {w.members ? "Members" : "Free"} ·{" "}
                  {count === undefined ? "…" : count === null ? <span className={s.warn}>offline</span> : `${count} playing`}
                </span>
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
        })}
      </div>
      <p className={`${s.p} ${s.small} ${s.faint}`}>Switching world reloads the game, so it asks first.</p>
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
                {timer.endsAt === null ? "▶" : "❚❚"}
              </button>
              <button type="button" className={s.pbtn} onClick={() => t.reset(timer.id)} aria-label={`Reset ${timer.name}`}>
                ↺
              </button>
              <button type="button" className={s.pbtn} onClick={() => t.remove(timer.id)} aria-label={`Delete ${timer.name}`}>
                ✕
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
          if (!Number.isFinite(m) || m <= 0) return;
          t.add(name || `${m} min`, m * 60);
          setName("");
        }}
      >
        <input className={s.input} aria-label="Timer name" placeholder="Name (e.g. Logs)" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} />
        <input className={s.input} style={{ width: 64 }} aria-label="Minutes" type="number" min="0.1" step="any" value={minutes} onChange={(e) => setMinutes(e.target.value)} />
        <span className={s.dim}>min</span>
        <button type="submit" className={s.btn}>
          Start
        </button>
      </form>
      <div className={s.row}>
        {PRESETS.map(([label, secs]) => (
          <button key={label} type="button" className={`${s.btn} ${s.btnQuiet}`} onClick={() => t.add(label, secs)}>
            {label}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- News

export function NewsPane({ ctx }: { ctx: PlayCtx }) {
  const [reading, setReading] = useState<string | null>(null);
  if (reading) {
    return (
      <div className={s.pbFlush}>
        <div className={s.row} style={{ padding: "5px 8px", borderBottom: "1px solid var(--ed)" }}>
          <button type="button" className={s.pbtn} onClick={() => setReading(null)}>
            ← All news
          </button>
        </div>
        <iframe className={s.pageFrame} src={`/news/${reading}`} title="News post" />
      </div>
    );
  }
  return (
    <div className={s.pb} style={{ padding: 0 }}>
      <div className={s.items}>
        {ctx.news.map((n) => (
          <button key={n.slug} type="button" style={{ textAlign: "left", display: "block", width: "100%" }} onClick={() => setReading(n.slug)}>
            <b>{n.title}</b>
            <br />
            <span className={`${s.small} ${s.faint}`}>
              {day(n.date)} · {n.category}
            </span>
          </button>
        ))}
        {ctx.news.length === 0 ? <p className={s.p}>No news yet.</p> : null}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- Pages

/**
 * One of this site’s own pages in a frame. Links inside it change only this
 * pane; the header steps back and forward through what it has shown.
 */
export function PagePane({ path, frameRef, onPath }: { path: string; frameRef: React.RefObject<HTMLIFrameElement | null>; onPath: (path: string) => void }) {
  return (
    <iframe
      ref={frameRef}
      className={s.pageFrame}
      src={path}
      title={path}
      onLoad={(e) => {
        try {
          const loc = e.currentTarget.contentWindow?.location;
          if (loc) onPath(loc.pathname + loc.search);
        } catch {
          /* a page on another origin: leave the path as it was */
        }
      }}
    />
  );
}

export function pathFor(tool: ToolId): string | null {
  if (tool === "map") return "/worldmap";
  if (tool === "clans") return "/clans";
  return pagePath(tool);
}

// ---------------------------------------------------------------- Help

export function HelpPane({ ctx }: { ctx: PlayCtx }) {
  return (
    <div className={`${s.col} ${s.help}`}>
      <h3 className={s.h3}>How this window works</h3>
      <ol>
        <li>
          <b>Your game is never replaced.</b> Nothing you open, in the bar or anywhere else, can close it or take its place. It only closes when you press its own <span className={s.kbd}>Close game</span> (or close its tab), and both ask first.
        </li>
        <li>
          <b>The bar shows what’s open in this tab.</b> A lit item is open. Point at one to see where it will go; click it to open it. Clicking a lit one shows you where it is.
        </li>
        <li>
          <b>New things go to the right-hand column</b>, at the bottom. In a tab without the game, the first thing goes in the big area. If the column is full (4), close something with <span className={s.kbd}>×</span> first: nothing is pushed out.
        </li>
        <li>
          <b>Links inside a pane change only that pane.</b> Its ← → step back and forward. ↗ opens the same page in a new browser tab.
        </li>
        <li>
          <b>Tabs are arrangements you keep.</b> <span className={s.kbd}>+</span> makes a new one from a layout. Your game stays in the tab it’s in; another tab that wants it offers to move it there, and moving does not restart it. Right-click a tab to rename it or save it as a layout.
        </li>
        <li>
          <b>Two sign-ins.</b> The game has its own login screen. <span className={s.kbd}>Log in</span> at the top right signs you in to the website, for messages, invites and your log.
        </li>
      </ol>
      <p className={`${s.p} ${s.small} ${s.faint}`}>
        Your tabs are kept in this browser.{" "}
        <button type="button" className={s.linkBtn} onClick={ctx.resetLayout}>
          Reset the layout
        </button>{" "}
        (asks first; the game keeps running).
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- Settings

export function SettingsPane({ ctx }: { ctx: PlayCtx }) {
  const st = ctx.settings;
  return (
    <div className={s.col}>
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
      <div className={s.well} style={{ padding: 8 }}>
        <p className={`${s.p} ${s.small} ${s.dim}`}>
          Closing the game always asks first. That one is not a setting.
        </p>
      </div>
      <div className={s.row}>
        <button type="button" className={`${s.btn} ${s.btnQuiet}`} onClick={ctx.resetLayout}>
          Reset tabs and layout…
        </button>
      </div>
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
