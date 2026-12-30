"use client";

import { useEffect, useId, useRef, useState, type CSSProperties } from "react";

import { FITS, NICK_COLOURS, SHOW_MAX, contrastWarnings, isCustom, playVars, type Fit, type Theme, type ThemeColors, type ThemeToken } from "@/lib/play/themes";

import s from "./Play.module.css";
import { PRESETS, presetUrl } from "./pictures";
import t from "./Themes.module.css";
import type { AppearanceCtx, Said } from "./useAppearance";

/** A theme's own variables, set on an element so everything inside it wears that theme: a card is the real stone, tab and well, and cannot drift from the window. */
function wearing(theme: Pick<Theme, "colors" | "background">, url: string | null): CSSProperties {
  return playVars(theme, url) as CSSProperties;
}

/**
 * A theme as the menus show it: a square of its stone with its bevel, lit
 * edge above and left and dark edge below and right, as the kit's swatch —
 * the trim is what tells the places apart.
 */
export function Swatch({ colors }: { colors: ThemeColors }) {
  return (
    <span
      className={t.swatch}
      aria-hidden="true"
      style={{ background: colors.stone, borderColor: `${colors["edge-lit"]} ${colors["edge-dark"]} ${colors["edge-dark"]} ${colors["edge-lit"]}` }}
    />
  );
}

/** Three of the era's chat colours on the log's own ground, under names from Lumbridge. */
const NAMES = ["Hans", "Bob", "Duke"];

/**
 * One theme as a card, as the kit's Appearance cards: the window's own tab
 * and well under that theme's variables, its picture behind the stone. A
 * click wears it; the button under it opens the editor.
 */
function Card({ theme, chosen, url, onPick, onEdit }: { theme: Theme; chosen: boolean; url: string | null; onPick: () => void; onEdit: () => void }) {
  return (
    <div className={t.cardWrap}>
      <button type="button" aria-pressed={chosen} onClick={onPick} className={`${t.card} ${chosen ? t.chosen : ""}`} style={wearing(theme, url)}>
        <span className={t.cardTabs}>
          <span className={`${t.miniTab} ${t.miniTabOn}`} />
          <span className={t.miniTab} />
          <span className={t.miniTab} />
        </span>
        <span className={t.cardName}>{theme.name}</span>
        <span className={t.cardLine}>
          World 1 <span className={s.dim}>· 43 ms</span>
        </span>
        <span className={t.cardWell}>
          {NAMES.map((name, i) => (
            <span key={name} style={{ color: NICK_COLOURS[i] }}>
              {name}
            </span>
          ))}
        </span>
      </button>
      <button type="button" className={`${s.btn} ${t.cardEdit}`} onClick={onEdit}>
        {isCustom(theme) ? "Edit" : "Customise"}
      </button>
    </div>
  );
}

/** A hidden file input, opened by a button: the browser's own dialog, never a path from the page. */
function useFilePicker(accept: string, then: (file: File) => void) {
  const input = useRef<HTMLInputElement>(null);
  const field = (
    <input
      ref={input}
      type="file"
      accept={accept}
      hidden
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) then(file);
      }}
    />
  );
  return { field, open: () => input.current?.click() };
}

function Note({ said }: { said: Said }) {
  if (!said) return null;
  return (
    <p role={said.alert ? "alert" : "status"} className={`${s.p} ${s.small} ${said.alert ? t.warn : s.dim}`}>
      {said.text}
    </p>
  );
}

/**
 * Settings' Theme section: a card per theme, the player's own after the
 * built-ins, and Import theme…. The editor takes its place while it is open.
 * A change applies to the whole window at once and reloads nothing; the
 * game's own page and the website's pages in panes are never themed.
 */
export function ThemeSection({ look, onDelete }: { look: AppearanceCtx; onDelete: (name: string, wearing: boolean, go: () => void) => void }) {
  const [said, setSaid] = useState<Said>(null);
  const [busy, setBusy] = useState(false);
  const picker = useFilePicker(".zktheme,application/json", (file) => {
    setBusy(true);
    setSaid(null);
    look
      .importTheme(file)
      .then(setSaid, () => setSaid({ text: "That didn't work, and the page couldn't say why.", alert: true }))
      .finally(() => setBusy(false));
  });

  if (look.editing) return <ThemeEditor look={look} onDelete={onDelete} />;

  return (
    <section className={s.col}>
      <h3 className={s.h3}>Theme</h3>
      <div className={t.cards}>
        {look.themes.map((theme) => (
          <Card
            key={theme.id}
            theme={theme}
            chosen={theme.id === look.chosen.id}
            url={theme.background ? (look.urls[theme.background.picture] ?? null) : null}
            onPick={() => look.choose(theme.id)}
            onEdit={() => look.edit(theme)}
          />
        ))}
      </div>
      <p className={`${s.p} ${s.small} ${s.dim}`}>Kept in this browser. A theme file carries one to another browser, or to Zanaris Kit and back.</p>
      <div className={s.row}>
        <button type="button" className={`${s.btn} ${t.quiet}`} disabled={busy} onClick={picker.open}>
          Import theme…
        </button>
        {picker.field}
      </div>
      <Note said={said} />
    </section>
  );
}

/** Every token, in the words a player would use for it, grouped by what it paints, as the kit's editor groups them. */
const GROUPS: readonly { title: string; rows: readonly [ThemeToken, string][] }[] = [
  {
    title: "Surfaces",
    rows: [
      ["ink", "Ink: behind everything"],
      ["stone", "Panels"],
      ["stone-lit", "Lit stone: the open tab"],
      ["tab", "Tabs"],
      ["tab-down", "A tab being pressed"],
      ["well", "Wells: lists and fields"],
      ["window", "Window: around the game"],
    ],
  },
  {
    title: "Edges",
    rows: [
      ["edge-lit", "Lit edges"],
      ["edge-dark", "Dark edges"],
      ["outline", "Outlines"],
    ],
  },
  {
    title: "Text",
    rows: [
      ["cream", "Text"],
      ["dim", "Quieter text"],
      ["faint", "Quietest text"],
      ["gold", "Headings"],
      ["link", "Links"],
    ],
  },
  {
    title: "Signals",
    rows: [
      ["good", "Good news"],
      ["warn", "Warnings"],
      ["alarm", "Alarms"],
      ["red", "Red buttons"],
      ["red-lit", "A red button's lit edge"],
      ["red-edge", "A red button's dark edge"],
    ],
  },
];

const FIT_LABELS: Readonly<Record<Fit, string>> = { cover: "Fill the window", contain: "Fit inside", tile: "Tile" };

/** One colour: its name, a colour well, and a hex field that applies only a whole `#rrggbb`, so typing a colour out never paints half of one. */
function ColorRow({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  const [typed, setTyped] = useState(value);
  // A colour changed from the well, or by Cancel, shows in the field at once.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => setTyped(value), [value]);
  return (
    <li className={t.colorRow}>
      <label htmlFor={id} className={t.colorLabel}>
        {label}
      </label>
      <input type="color" aria-label={`${label}: pick`} value={value} onChange={(e) => onChange(e.target.value)} className={t.colorWell} />
      <input
        id={id}
        value={typed}
        spellCheck={false}
        onChange={(e) => {
          setTyped(e.target.value);
          if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toLowerCase());
        }}
        onBlur={() => setTyped(value)}
        className={`${s.input} ${t.hex}`}
      />
    </li>
  );
}

/**
 * The theme editor, the kit's, in place of the Theme section while it is
 * open. The whole window wears the draft, so the changes are seen on the
 * window itself; nothing is kept until Save, which also makes it the theme
 * the window wears, and Cancel puts the window back. Every colour is the
 * player's to set: the warnings say when a pair reads worse than 2004
 * stone's, and saving is still their call. The actions stay pinned under the
 * fields, so Save is never a scroll away from the colour just changed.
 */
function ThemeEditor({ look, onDelete }: { look: AppearanceCtx; onDelete: (name: string, wearing: boolean, go: () => void) => void }) {
  const editing = look.editing!;
  const { draft, initial } = editing;
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<Said>(null);
  const nameId = useId();
  const fitId = useId();
  const showId = useId();
  const saved = initial.id !== null;
  const changed = JSON.stringify(draft) !== JSON.stringify(initial);
  const warnings = contrastWarnings(draft.colors);

  const run = (request: () => Promise<Said>) => {
    setBusy(true);
    setSaid(null);
    request()
      .then(setSaid, () => setSaid({ text: "That didn't work, and the page couldn't say why.", alert: true }))
      .finally(() => setBusy(false));
  };
  const picker = useFilePicker("image/png,image/jpeg,image/webp,image/gif", (file) => run(() => look.choosePicture(file)));

  return (
    <section className={t.editor}>
      <div className={t.editorBody}>
        <h3 className={s.h3}>{saved ? "Edit theme" : "New theme"}</h3>

        <label className={s.lbl} htmlFor={nameId}>
          Name
        </label>
        <input id={nameId} className={s.input} value={draft.name} maxLength={40} onChange={(e) => look.setDraft((d) => ({ ...d, name: e.target.value }))} />

        {warnings.length > 0 ? (
          <div role="status" className={`${s.small} ${t.warn}`}>
            <p className={s.p}>Hard on the eyes:</p>
            <ul className={t.warnList}>
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        ) : null}

        <h4 className={t.h4}>Picture</h4>
        <ul className={t.gallery}>
          {PRESETS.map((preset) => (
            <li key={preset.id}>
              <button
                type="button"
                disabled={busy}
                title={preset.name}
                aria-label={preset.name}
                aria-pressed={draft.background !== null && look.presetPictures[preset.id] === draft.background.picture}
                onClick={() => run(() => look.pickPreset(preset))}
                className={t.thumb}
                style={{ backgroundImage: `url("${presetUrl(preset)}")`, backgroundSize: preset.fit === "tile" ? "50%" : "cover" }}
              />
              <span aria-hidden="true" className={t.thumbName}>
                {preset.name}
              </span>
            </li>
          ))}
        </ul>
        <div className={s.row}>
          <button type="button" className={`${s.btn} ${t.quiet}`} disabled={busy} onClick={picker.open}>
            Choose your own…
          </button>
          {picker.field}
          {draft.background ? (
            <button type="button" className={`${s.btn} ${t.quiet}`} disabled={busy} onClick={() => look.setDraft((d) => ({ ...d, background: null }))}>
              Remove
            </button>
          ) : null}
        </div>
        {draft.background ? (
          <>
            <div className={t.field}>
              <label htmlFor={fitId} className={t.fieldLabel}>
                Fit
              </label>
              <select
                id={fitId}
                className={s.input}
                value={draft.background.fit}
                onChange={(e) => {
                  const fit = FITS.find((f) => f === e.target.value);
                  if (fit) look.setDraft((d) => (d.background ? { ...d, background: { ...d.background, fit } } : d));
                }}
              >
                {FITS.map((fit) => (
                  <option key={fit} value={fit}>
                    {FIT_LABELS[fit]}
                  </option>
                ))}
              </select>
            </div>
            <div className={t.field}>
              <label htmlFor={showId} className={t.fieldLabel}>
                Show through
              </label>
              <input
                id={showId}
                type="range"
                min={0}
                max={Math.round(SHOW_MAX * 100)}
                step={5}
                value={Math.round(draft.background.show * 100)}
                onChange={(e) => {
                  const show = Number(e.target.value) / 100;
                  look.setDraft((d) => (d.background ? { ...d, background: { ...d.background, show } } : d));
                }}
                className={t.range}
              />
              <span className={t.percent}>{Math.round(draft.background.show * 100)}%</span>
            </div>
          </>
        ) : (
          <p className={`${s.p} ${s.small} ${s.faint}`}>Or one of your own: PNG, JPEG, WebP or GIF, up to 10 MB.</p>
        )}

        {GROUPS.map((group) => (
          <section key={group.title} className={s.col} style={{ gap: 4 }}>
            <h4 className={t.h4}>{group.title}</h4>
            <ul className={`${s.well} ${t.colors}`}>
              {group.rows.map(([token, label]) => (
                <ColorRow key={token} label={label} value={draft.colors[token]} onChange={(value) => look.setDraft((d) => ({ ...d, colors: { ...d.colors, [token]: value } }))} />
              ))}
            </ul>
          </section>
        ))}
      </div>

      <div className={t.editorBar}>
        <Note said={said} />
        <div className={s.row} style={{ flexWrap: "wrap" }}>
          <button
            type="button"
            className={s.btn}
            disabled={busy}
            onClick={() => {
              setSaid(look.save());
            }}
          >
            Save
          </button>
          <button type="button" className={`${s.btn} ${t.quiet}`} disabled={busy} onClick={look.cancel}>
            Cancel
          </button>
          <button type="button" className={`${s.btn} ${t.quiet}`} disabled={busy} onClick={() => run(look.exportDraft)}>
            Export…
          </button>
          {changed ? <span className={`${s.small} ${s.faint}`}>Unsaved changes</span> : null}
          {saved ? (
            <button type="button" className={t.delete} disabled={busy} onClick={() => onDelete(initial.name, look.chosen.id === initial.id, look.remove)}>
              Delete
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}
