"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { THEME_FILE_MAX, readThemeFile, themeFileName, writeThemeFile } from "@/lib/play/theme-file";
import {
  APPEARANCE_KEY,
  DEFAULT_THEME,
  LOOK_KEY,
  LOOK_SELECTOR,
  LOOK_STYLE_ID,
  NO_APPEARANCE,
  THEMES,
  addTheme,
  declarations,
  deleteTheme,
  draftOf,
  isCustom,
  picturesNamed,
  playVars,
  readAppearance,
  saveTheme,
  themeById,
  type Appearance,
  type Background,
  type Theme,
  type ThemeDraft,
} from "@/lib/play/themes";

import { addPicture, pictureUrl, presetUrl, prunePictures, readPicture, type Preset } from "./pictures";
import { useWriteWhenChanged } from "./useWriteWhenChanged";

/** The editor's state: what it opened on, and what it holds now. */
export type Editing = { readonly initial: ThemeDraft; readonly draft: ThemeDraft };

/** What a request answers: nothing to say, or a sentence, and whether it is a refusal. */
export type Said = { readonly text: string; readonly alert: boolean } | null;

export type AppearanceCtx = {
  readonly appearance: Appearance;
  /** Every theme, built-ins first, then the player's own. */
  readonly themes: readonly Theme[];
  /** The theme the window is set to wear, which a draft open in the editor is worn over. */
  readonly chosen: Theme;
  readonly editing: Editing | null;
  /** Where each stored picture is drawn from, once loaded. */
  readonly urls: Readonly<Record<string, string>>;
  /** The stored name of each of the kit's pictures picked on this page, so the gallery can mark the one the draft wears. */
  readonly presetPictures: Readonly<Record<string, string>>;
  choose(id: string): void;
  /** Opens the editor: a built-in as a copy, one of the player's own as it is. Keeps a draft already open. */
  edit(theme: Theme): void;
  setDraft(update: (draft: ThemeDraft) => ThemeDraft): void;
  cancel(): void;
  save(): Said;
  remove(): void;
  choosePicture(file: File): Promise<Said>;
  pickPreset(preset: Preset): Promise<Said>;
  importTheme(file: File): Promise<Said>;
  exportDraft(): Promise<Said>;
};

/** A new picture starts showing this much, which leaves every word on solid enough stone. */
const FIRST_SHOW = 0.35;

const random = (): string => Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => b.toString(16).padStart(2, "0")).join("");

function lookStyle(): HTMLStyleElement {
  const found = document.getElementById(LOOK_STYLE_ID);
  if (found instanceof HTMLStyleElement) return found;
  const style = document.createElement("style");
  style.id = LOOK_STYLE_ID;
  document.head.appendChild(style);
  return style;
}

/**
 * The window's theme, as the kit's main and Settings hold it between them:
 * what this browser keeps, the editor's draft, and the look on the page.
 *
 * The look goes on a style element of its own, over `.app`'s block, so every
 * pane, menu and native view takes it without a prop. While the editor is
 * open the window wears the draft, as every kit window wears it, and nothing
 * is kept until Save; Cancel puts the window back. A change in another
 * browser tab of `/play` is taken here too.
 */
export function useAppearance(): AppearanceCtx {
  const [appearance, setAppearance] = useState<Appearance>(NO_APPEARANCE);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [presetPictures, setPresetPictures] = useState<Record<string, string>>({});

  // Reading back, and taking what another tab writes.
  useEffect(() => {
    const read = (raw: string | null): Appearance => {
      try {
        return readAppearance(JSON.parse(raw ?? "null"));
      } catch {
        return NO_APPEARANCE;
      }
    };
    const kept = read(localStorage.getItem(APPEARANCE_KEY));
    // Read once the page is in the browser, as the window's other settings are: the server has no storage to read.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setAppearance(kept);
    setReady(true);
    void prunePictures(picturesNamed(kept, null));
    const onStorage = (e: StorageEvent) => {
      if (e.key === APPEARANCE_KEY) setAppearance(read(e.newValue));
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  useWriteWhenChanged(ready, APPEARANCE_KEY, JSON.stringify(appearance));

  const chosen = themeById(appearance.theme, appearance.custom);
  const look = editing?.draft ?? chosen;

  // Every picture a theme names, loaded once, for the window and the cards.
  const named = useMemo(() => [...picturesNamed(appearance, editing?.draft ?? null)].sort().join(), [appearance, editing]);
  useEffect(() => {
    if (!named) return;
    let live = true;
    void Promise.all(named.split(",").map(async (name) => [name, await pictureUrl(name)] as const)).then((found) => {
      if (!live) return;
      setUrls((cur) => {
        const next = { ...cur };
        for (const [name, url] of found) if (url) next[name] = url;
        return next;
      });
    });
    return () => {
      live = false;
    };
  }, [named]);

  // The look on the page, and the chosen theme's for the next load's first script.
  const lookUrl = look.background ? (urls[look.background.picture] ?? null) : null;
  const css = declarations(playVars(look, lookUrl));
  useEffect(() => {
    if (!ready) return;
    lookStyle().textContent = `${LOOK_SELECTOR}{${css}}`;
  }, [ready, css]);
  const early = chosen.id === DEFAULT_THEME ? null : declarations(playVars(chosen, null));
  useEffect(() => {
    if (!ready) return;
    if (early === null) localStorage.removeItem(LOOK_KEY);
    else localStorage.setItem(LOOK_KEY, early);
  }, [ready, early]);

  // A draft with changes asks before the page goes, as closing the kit's Settings asks.
  const unsaved = editing !== null && JSON.stringify(editing.draft) !== JSON.stringify(editing.initial);
  useEffect(() => {
    if (!unsaved) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);

  const choose = useCallback((id: string) => setAppearance((a) => ({ ...a, theme: id })), []);
  const edit = useCallback((theme: Theme) => {
    const draft = draftOf(theme, isCustom(theme));
    setEditing((e) => e ?? { initial: draft, draft });
  }, []);
  const setDraft = useCallback((update: (draft: ThemeDraft) => ThemeDraft) => setEditing((e) => (e ? { ...e, draft: update(e.draft) } : e)), []);
  const cancel = useCallback(() => {
    setEditing(null);
  }, []);

  const save = (): Said => {
    if (!editing) return null;
    const placed = saveTheme(appearance, editing.draft, random);
    if ("error" in placed) return { text: placed.error, alert: true };
    setAppearance(placed.appearance);
    setEditing(null);
    void prunePictures(picturesNamed(placed.appearance, null));
    return null;
  };

  const remove = () => {
    const id = editing?.initial.id;
    if (!id) return;
    const next = deleteTheme(appearance, id);
    setAppearance(next);
    setEditing(null);
    void prunePictures(picturesNamed(next, null));
  };

  const setPicture = (picture: string, fit: Background["fit"] | null) =>
    setDraft((d) => ({ ...d, background: { picture, fit: fit ?? d.background?.fit ?? "cover", show: d.background?.show ?? FIRST_SHOW } }));

  const choosePicture = async (file: File): Promise<Said> => {
    // Sized before it is read: a file far past the limit costs nothing to refuse.
    if (file.size > THEME_FILE_MAX) return { text: `That picture is ${(file.size / 1024 / 1024).toFixed(1)} MB. A theme can carry one of up to 10 MB.`, alert: true };
    const stored = await addPicture(new Uint8Array(await file.arrayBuffer()));
    if ("error" in stored) return { text: stored.error, alert: true };
    setPicture(stored.picture, null);
    return null;
  };

  /** A preset brings its own fit — a texture tiles, the title screen fills — and keeps how much the draft lets through. */
  const pickPreset = async (preset: Preset): Promise<Said> => {
    try {
      const res = await fetch(presetUrl(preset));
      if (!res.ok) throw new Error(String(res.status));
      const stored = await addPicture(new Uint8Array(await res.arrayBuffer()));
      if ("error" in stored) return { text: stored.error, alert: true };
      setPicture(stored.picture, preset.fit);
      setPresetPictures((cur) => ({ ...cur, [preset.id]: stored.picture }));
      return null;
    } catch {
      return { text: `Couldn't load ${preset.name}. Try again in a moment.`, alert: true };
    }
  };

  const importTheme = async (file: File): Promise<Said> => {
    if (file.size > THEME_FILE_MAX) return { text: "That file is too big to be a Zanaris Kit theme.", alert: true };
    const read = readThemeFile(await file.text());
    if (!read.ok) return { text: read.error, alert: true };
    let background: Background | null = null;
    if (read.theme.background) {
      const stored = await addPicture(read.theme.background.bytes);
      if ("error" in stored) return { text: stored.error, alert: true };
      background = { picture: stored.picture, fit: read.theme.background.fit, show: read.theme.background.show };
    }
    const placed = addTheme(appearance, { name: read.theme.name, colors: read.theme.colors, background }, random);
    if ("error" in placed) {
      void prunePictures(picturesNamed(appearance, editing?.draft ?? null));
      return { text: placed.error, alert: true };
    }
    setAppearance(placed.appearance);
    return { text: `Added ${placed.theme.name}.`, alert: false };
  };

  const exportDraft = async (): Promise<Said> => {
    if (!editing) return null;
    const { draft } = editing;
    const picture = draft.background ? await readPicture(draft.background.picture) : null;
    const text = writeThemeFile(draft, picture);
    const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = themeFileName(draft.name);
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return draft.background && !picture ? { text: "Its picture is no longer here, so the file was written without one.", alert: true } : null;
  };

  return {
    appearance,
    themes: [...THEMES, ...appearance.custom],
    chosen,
    editing,
    urls,
    presetPictures,
    choose,
    edit,
    setDraft,
    cancel,
    save,
    remove,
    choosePicture,
    pickPreset,
    importTheme,
    exportDraft,
  };
}
