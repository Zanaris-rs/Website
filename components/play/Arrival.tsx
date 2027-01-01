"use client";

import { useEffect } from "react";

import DisclaimerText from "@/components/site/DisclaimerText";
import type { ArrivalStep } from "@/lib/play/arrival";
import { LOSTCITY_SITE_URL } from "@/lib/site";

import { Close } from "./Glyphs";
import s from "./Play.module.css";

/**
 * The first time a browser opens the app: what this is and is not, then what
 * Zanaris is. Each is a sheet over the window and is read once
 * (`lib/play/arrival.ts`); the game does not start behind them.
 *
 * The first disclaimer is an acknowledgment: no ×, Escape does nothing and
 * the dim around it takes no click. Opened again (`again`, About Zanaris or
 * `/disclaimer`) it is a window like any other: ×, Escape, or a click beside
 * it. The welcome closes the way its button does.
 */
export default function Arrival({ step, again, onDone }: { step: ArrivalStep; again?: boolean; onDone(): void }) {
  const closable = step !== "disclaimer" || again === true;

  // Escape belongs to this window while it is open: nothing behind it (a menu, the Look) reacts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      if (closable) onDone();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [closable, onDone]);

  const close = closable ? (
    <button type="button" className={s.iconBtn} onClick={onDone} title="Close (Esc)" aria-label="Close">
      <Close />
    </button>
  ) : null;
  const onScrim = closable ? (e: React.MouseEvent) => e.target === e.currentTarget && onDone() : undefined;

  if (step === "disclaimer") {
    return (
      <div className={s.scrim} onMouseDown={onScrim}>
        <div className={`${s.dialog} ${s.helpSheet} ${s.arrival}`} role="dialog" aria-modal="true" aria-label="Non-affiliation disclaimer">
          <header className={s.dialogHead}>
            <h2>Non-affiliation disclaimer</h2>
            {close}
          </header>
          <div className={`${s.dialogBody} ${s.rules} ${s.disclaimer}`}>
            <DisclaimerText c={{ lead: s.arrivalLead, green: s.arrivalGreen, red: s.arrivalRed, link: s.arrivalLink, rule: s.arrivalRule }} newTab />
          </div>
          <div className={s.dialogActions}>
            <a className={s.btn} href={LOSTCITY_SITE_URL} target="_blank" rel="noopener">
              Lost City
            </a>
            <button type="button" className={`${s.btn} ${s.btnRed}`} autoFocus onClick={onDone}>
              {again ? "Close" : "I understand"}
            </button>
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className={s.scrim}>
      <div className={`${s.dialog} ${s.welcome}`} role="dialog" aria-modal="true" aria-labelledby="zanaris-welcome-title">
        <header className={s.dialogHead}>
          <h2 id="zanaris-welcome-title">Welcome to Zanaris</h2>
          {close}
        </header>
        <div className={s.welcomeArt} aria-hidden="true">
          <span className={s.welcomeMoon} />
        </div>
        <div className={s.welcomeBody}>
          <p>
            Zanaris was never meant to be one place. It was a nexus: the plane where the realities meet, reached by
            those who knew the way through a shed in the swamp.
          </p>
          <p>
            It drifted. <b>Zanaris is the moon now</b>, hung over every world at once, and whoever looks up sees the
            same one.
          </p>
          <p>
            Here that is the game as it was in 2004, and everyone who plays it beside it: the square, the logs, the
            clans, the hiscores, the chat. Open what you like; the game keeps running through all of it.
          </p>
        </div>
        <div className={s.dialogActions}>
          <button type="button" className={`${s.btn} ${s.btnRed}`} autoFocus onClick={onDone}>
            Enter Zanaris
          </button>
        </div>
      </div>
    </div>
  );
}
