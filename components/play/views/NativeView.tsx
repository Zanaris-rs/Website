"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";

import { PlaceNavProvider } from "@/components/site/PlaceNav";
import { logHref } from "@/lib/adventurer-log/href";
import type { PlayAccount } from "@/lib/play/account";
import { peekTarget } from "@/lib/play/peek";
import { linkTarget, type ViewResponse } from "@/lib/play/views";

import Peek, { type PeekAt } from "../Peek";
import s from "../Play.module.css";
import v from "./Views.module.css";

/**
 * What a native view may ask of the window, bound to the pane it is in.
 * Nothing in a view navigates the window: the game runs in it.
 */
/**
 * A view whose data ships with the app says what it shows, for its page's
 * tab ("Dragon Slayer"); null for a list, which keeps its pane's name.
 */
export function useViewTitle(ctx: ViewCtx, title: string | null): void {
  const say = useEffectEvent((t: string | null) => ctx.setTitle?.(t));
  useEffect(() => {
    say(title);
  }, [title]);
}

export type ViewCtx = {
  /** The address this pane shows. */
  readonly address: string;
  readonly account: PlayAccount | null;
  /** Opens an address from this pane, as the window's setting says: this pane moves on, or a new pane beside it. */
  open(address: string): void;
  /** This pane shows `address` instead, without a step on its back arrow. */
  replace(address: string): void;
  /** A page on this site with no view of its own, framed in a pane. */
  openPage(address: string): void;
  /**
   * Ctrl- or ⌘-click on a link to a place: it opens in a new tab. Without
   * it, such a click is the browser's own.
   */
  openNew?(address: string): void;
  /** Shift-click on a link to a place: it opens in a new pane beside this one. */
  openPane?(address: string): void;
  /** Middle-click on a link to a place: it opens as a page behind this one, as a browser opens a tab behind. */
  openBehind?(address: string): void;
  /**
   * What this view is showing, in a few words ("Dragon Slayer", "Goblin"):
   * the name on its page's tab. Views that fetch say it by themselves (the
   * answer's title); views whose data ships with the app say it when they know.
   */
  setTitle?(title: string | null): void;
  /** Shows the chat pane, opening it if it isn't open. */
  openChat?(): void;
  /** The app's own menu for a link to a view, at a point on the screen. */
  linkMenu(address: string, x: number, y: number): void;
  /** A link to the game: the window shows the game it has. True when it was one. */
  gameLink(url: URL): boolean;
  openLogin(): void;
  say(text: React.ReactNode): void;
  /**
   * A form in this pane has finished and names where to go next: a place in
   * the app, after the account is read again (it may have signed out).
   */
  go(address: string): void;
  /**
   * Changes when something this view shows may have changed elsewhere (a log
   * saved in Edit your log): the view reads again, keeping what it shows
   * until the new reading lands.
   */
  readonly stamp?: number;
};

type Loaded = { address: string; who: string | null; tries: number; state: { kind: "ok"; response: ViewResponse } | { kind: "failed" } };

/**
 * A view's data from `GET /api/play/view`, read again when the pane's address
 * changes, with the loading and failed states every view shares. A directory
 * search that names a log opens that log, and the directory goes back to its
 * list.
 */
export default function NativeView({ ctx, render }: { ctx: ViewCtx; render: (response: ViewResponse) => React.ReactNode }) {
  const [tries, setTries] = useState(0);
  // Stored with the address and try it answers, as the hiscores table does,
  // so a new address shows "Loading…" rather than the last one's data.
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  // Who is reading matters as much as where: signing in or out in the app
  // reads the view again, so "Your log", gz and reply follow the account.
  const who = ctx.account?.username ?? null;
  // A pane read again for a form that saved keeps showing what it had until
  // the new reading lands, so the form under the pointer isn't swapped for
  // "Loading…" and back.
  const current = loaded && loaded.address === ctx.address && loaded.who === who ? loaded.state : null;

  // The forms' way back to this pane, one object for the pane's life: a form
  // that waits on it (Records polls) must not start over on every render.
  const goRef = useRef(ctx.go);
  useEffect(() => {
    goRef.current = ctx.go;
  });
  const place = useMemo(() => ({ reload: () => setTries((t) => t + 1), go: (href: string) => goRef.current(href) }), []);

  const onFound = useEffectEvent((name: string) => {
    const rest = new URL(ctx.address, "http://x");
    rest.searchParams.delete("name");
    ctx.replace(rest.pathname + rest.search);
    ctx.open(logHref(name));
  });

  useEffect(() => {
    const address = ctx.address;
    let active = true;
    void (async () => {
      let state: Loaded["state"];
      try {
        const response = await fetch(`/api/play/view?at=${encodeURIComponent(address)}`);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        state = { kind: "ok", response: (await response.json()) as ViewResponse };
      } catch {
        state = { kind: "failed" };
      }
      if (!active) return;
      if (state.kind === "ok" && state.response.view.kind === "logs" && state.response.view.found) {
        const found = state.response.view.found;
        // The list is drawn too: if this pane cannot go back to it (the plain
        // directory is open in another pane), it shows that, not "Loading…".
        setLoaded({ address, who, tries, state: { kind: "ok", response: { ...state.response, view: { ...state.response.view, found: null } } } });
        onFound(found);
        return;
      }
      setLoaded({ address, who, tries, state });
    })();
    return () => {
      active = false;
    };
  }, [ctx.address, who, tries, ctx.stamp]);

  const title = current?.kind === "ok" ? current.response.title : null;
  const sayTitle = useEffectEvent((t: string) => ctx.setTitle?.(t));
  useEffect(() => {
    if (title) sayTitle(title);
  }, [title]);

  if (current === null) return <div className={v.state}>Loading…</div>;
  if (current.kind === "failed") {
    return (
      <div className={v.state}>
        <p>Unavailable right now. Try again shortly.</p>
        <button type="button" className={s.btn} onClick={() => setTries((t) => t + 1)}>
          Try again
        </button>
      </div>
    );
  }
  const { view } = current.response;
  if (view.kind === "missing") {
    if (!view.next?.length) return <div className={v.state}>{view.text}</div>;
    // Its links are the app's, like any view's: they open in this pane.
    return (
      <ViewLinks key={ctx.address} ctx={ctx} className={v.state}>
        <p>{view.text}</p>
        <p className={v.stateNext}>
          {view.next.map((link, i) => (
            <span key={link.href}>
              {i > 0 ? " · " : null}
              <a className={v.a} href={link.href}>
                {link.label}
              </a>
            </span>
          ))}
        </p>
      </ViewLinks>
    );
  }
  return (
    <PlaceNavProvider value={place}>
      <ViewLinks key={ctx.address} ctx={ctx}>
        {render(current.response)}
      </ViewLinks>
    </PlaceNavProvider>
  );
}

/**
 * Takes over every link and form inside a view, after the view's own handlers
 * have had their turn: nothing in a pane may move the window, which holds the
 * game. A link with a modifier, or a middle click, is the browser's.
 */
export function ViewLinks({ ctx, children, className }: { ctx: ViewCtx; children: React.ReactNode; className?: string }) {
  // A peek card: the pointer (a mouse's, not a finger's) or the keyboard's
  // focus resting on a link to a player, an item or a monster shows a few
  // facts about it. A click still opens it; the card goes on any click,
  // scroll or Escape, and when the pointer or focus leaves the link.
  const [peek, setPeek] = useState<{ at: PeekAt; container: Element; anchor: Element } | null>(null);
  // The link being waited on or shown, its timer, and its title, held off
  // while the card shows so the browser's own tooltip doesn't cover it.
  // `by`: what asked for it, so a mouse moving elsewhere leaves a card the keyboard asked for.
  const peeking = useRef<{ anchor: Element | null; timer: number | null; title: string | null; by: "mouse" | "key" }>({ anchor: null, timer: null, title: null, by: "mouse" });

  function hidePeek() {
    const now = peeking.current;
    if (now.timer !== null) window.clearTimeout(now.timer);
    if (now.anchor && now.title !== null) now.anchor.setAttribute("title", now.title);
    peeking.current = { anchor: null, timer: null, title: null, by: "mouse" };
    setPeek(null);
  }

  function armPeek(a: Element, root: HTMLElement, by: "mouse" | "key") {
    if (peeking.current.anchor === a) return;
    hidePeek();
    const target = linkTarget(a.getAttribute("href") ?? "", ctx.address, window.location.origin);
    const address = target.kind === "pane" ? (peekTarget(target.address)?.address ?? null) : null;
    if (address === null) return;
    const timer = window.setTimeout(() => {
      if (!a.isConnected) return;
      const { left, top, right, bottom } = a.getBoundingClientRect();
      const title = a.getAttribute("title");
      if (title !== null) a.removeAttribute("title");
      peeking.current = { anchor: a, timer: null, title, by };
      setPeek({ at: { address, rect: { left, top, right, bottom } }, container: root.closest("[data-play-app]") ?? document.body, anchor: a });
    }, PEEK_DELAY);
    peeking.current = { anchor: a, timer, title: null, by };
  }

  const onAway = useEffectEvent(() => hidePeek());
  useEffect(() => {
    if (peek === null) return;
    const away = () => onAway();
    window.addEventListener("scroll", away, { capture: true, passive: true });
    window.addEventListener("resize", away);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("scroll", away, { capture: true });
      window.removeEventListener("resize", away);
      window.removeEventListener("blur", away);
    };
  }, [peek]);
  // Leaving (the pane moves on) takes the timer with it and gives a title back.
  useEffect(() => () => onAway(), []);

  function go(href: string, root: HTMLElement) {
    const target = linkTarget(href, ctx.address, window.location.origin);
    switch (target.kind) {
      case "here":
        root.querySelector(`#${CSS.escape(target.hash)}`)?.scrollIntoView({ block: "start" });
        return;
      case "pane":
        ctx.open(target.address);
        return;
      case "page":
        ctx.openPage(target.address);
        return;
      case "outside":
        if (!ctx.gameLink(new URL(target.url))) window.open(target.url, "_blank", "noopener,noreferrer");
        return;
      case "bad":
        ctx.say("That link doesn’t lead anywhere in Zanaris.");
    }
  }

  /** A click asking for a new tab, a new pane or a page behind, on a link to a place: true when it opened one. */
  function elsewhere(e: React.MouseEvent<HTMLDivElement>, how: "tab" | "pane" | "behind"): boolean {
    const a = (e.target as Element).closest?.("a[href]");
    const open = how === "tab" ? ctx.openNew : how === "behind" ? (ctx.openBehind ?? ctx.openPane) : ctx.openPane;
    if (!open || !a || !e.currentTarget.contains(a)) return false;
    const target = linkTarget(a.getAttribute("href") ?? "", ctx.address, window.location.origin);
    if (target.kind !== "pane") return false;
    e.preventDefault();
    open(target.address);
    return true;
  }

  return (
    <div
      className={className ?? v.view}
      onPointerOver={(e) => {
        if (e.pointerType !== "mouse") return;
        const a = (e.target as Element).closest?.("a[href]");
        if (a && e.currentTarget.contains(a)) armPeek(a, e.currentTarget, "mouse");
        // What was under the pointer may have been drawn again without it.
        else if (peeking.current.by === "mouse" && peeking.current.anchor && !peeking.current.anchor.contains(e.target as Node)) hidePeek();
      }}
      onPointerOut={(e) => {
        const anchor = peeking.current.anchor;
        if (e.pointerType !== "mouse" || !anchor || peeking.current.by !== "mouse") return;
        if (e.relatedTarget instanceof Node && anchor.contains(e.relatedTarget)) return;
        hidePeek();
      }}
      onPointerDown={hidePeek}
      onFocus={(e) => {
        const a = (e.target as Element).closest?.("a[href]");
        // The keyboard's focus only: a click focuses the link too, and goes.
        if (a && e.currentTarget.contains(a) && a.matches(":focus-visible")) armPeek(a, e.currentTarget, "key");
      }}
      onBlur={(e) => {
        const anchor = peeking.current.anchor;
        if (anchor && !(e.relatedTarget instanceof Node && anchor.contains(e.relatedTarget))) hidePeek();
      }}
      onClick={(e) => {
        hidePeek();
        if (e.defaultPrevented || e.button !== 0) return;
        if ((e.metaKey || e.ctrlKey) && elsewhere(e, "tab")) return;
        if (e.shiftKey && elsewhere(e, "pane")) return;
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        const a = (e.target as Element).closest?.("a[href]");
        if (!a || !e.currentTarget.contains(a) || a.hasAttribute("download")) return;
        e.preventDefault();
        go(a.getAttribute("href") ?? "", e.currentTarget);
      }}
      onAuxClick={(e) => {
        if (!e.defaultPrevented && e.button === 1) elsewhere(e, "behind");
      }}
      onContextMenu={(e) => {
        const a = (e.target as Element).closest?.("a[href]");
        if (!a || !e.currentTarget.contains(a)) return;
        const target = linkTarget(a.getAttribute("href") ?? "", ctx.address, window.location.origin);
        if (target.kind !== "pane") return;
        e.preventDefault();
        ctx.linkMenu(target.address, e.clientX, e.clientY);
      }}
      onSubmit={(e) => {
        if (e.defaultPrevented) return;
        const form = e.target as HTMLFormElement;
        e.preventDefault();
        const action = form.getAttribute("action") ?? ctx.address;
        if (form.method.toLowerCase() !== "get") {
          // A form that posts would take the window with it: it opens on its own page instead.
          ctx.openPage(new URL(action, window.location.origin + ctx.address).pathname);
          return;
        }
        const url = new URL(action, window.location.origin + ctx.address);
        url.search = new URLSearchParams(
          [...new FormData(form)].filter((entry): entry is [string, string] => typeof entry[1] === "string"),
        ).toString();
        go(url.pathname + url.search, e.currentTarget);
      }}
    >
      {children}
      {peek ? <Peek key={peek.at.address} at={peek.at} container={peek.container} anchor={peek.anchor} onClose={hidePeek} /> : null}
    </div>
  );
}

/** How long the pointer rests on a link before its card shows. */
const PEEK_DELAY = 400;
