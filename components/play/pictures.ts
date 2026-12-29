"use client";

import { MIME, checkPicture, pictureType, type PictureType } from "@/lib/play/theme-file";
import { PICTURE_NAME, type Fit } from "@/lib/play/themes";

/**
 * The pictures themes carry, kept in this browser's IndexedDB, as the kit
 * keeps them in its data folder (its `src/main/pictures.ts`).
 *
 * A picture comes from a file the player picked, from a theme file somebody
 * else made, or from the kit's own twelve (`PRESETS`). Every one goes through
 * `addPicture`, which reads its type off its first bytes and its size off its
 * header (`checkPicture`), and keeps it under its sha-256, so the same
 * picture twice is one entry and a theme names a picture by content. The
 * page draws a stored picture from an object URL made here.
 *
 * Too big for localStorage, which is why these are apart from the themes.
 */

const DB = "zanaris.play";
const STORE = "pictures";

/**
 * The kit's own pictures: the game's own art, made from the 274 content by
 * the kit's `scripts/make-pictures.mjs` and copied into `public/play/pictures/`.
 * Picking one stores its bytes, as a file of the player's is stored, so no
 * theme names one of these and the set can change.
 */
export type Preset = { readonly id: string; readonly name: string; readonly fit: Fit; readonly file: string };

export const PRESETS: readonly Preset[] = [
  { id: "title", name: "Title screen", fit: "cover", file: "title.jpg" },
  { id: "lava", name: "Lava", fit: "tile", file: "lava.png" },
  { id: "water", name: "Water", fit: "tile", file: "water.png" },
  { id: "swamp", name: "Swamp", fit: "tile", file: "swamp.png" },
  { id: "marble", name: "Marble", fit: "tile", file: "marble.png" },
  { id: "brick", name: "Brick", fit: "tile", file: "brick.png" },
  { id: "cobbles", name: "Cobbles", fit: "tile", file: "cobbles.png" },
  { id: "sandstone", name: "Sandstone", fit: "tile", file: "sandstone.png" },
  { id: "rock", name: "Rock", fit: "tile", file: "rock.png" },
  { id: "roof", name: "Roof tiles", fit: "tile", file: "roof.png" },
  { id: "thatch", name: "Thatch", fit: "tile", file: "thatch.png" },
  { id: "oak", name: "Oak", fit: "tile", file: "oak.png" },
];

export const presetUrl = (preset: Preset): string => `/play/pictures/${preset.file}`;

let opened: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  opened ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => {
      opened = null;
      reject(req.error ?? new Error("IndexedDB would not open"));
    };
  });
  return opened;
}

function request<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const tx = d.transaction(STORE, mode);
        const req = run(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = () => reject(tx.error ?? new Error("IndexedDB refused"));
      }),
  );
}

async function nameOf(bytes: Uint8Array, type: PictureType): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>);
  return `${Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("")}.${type}`;
}

/** Keeps a picture and answers its name, or says why not. */
export async function addPicture(bytes: Uint8Array): Promise<{ picture: string } | { error: string }> {
  const checked = checkPicture(bytes);
  if ("error" in checked) return checked;
  const picture = await nameOf(bytes, checked.type);
  try {
    await request("readwrite", (store) => store.put(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: MIME[checked.type] }), picture));
  } catch {
    return { error: "Couldn't keep that picture: this browser wouldn't store it. It may be out of room, or in a private window." };
  }
  return { picture };
}

/** A stored picture's bytes and type, or null when there is no such picture. */
export async function readPicture(picture: string): Promise<{ bytes: Uint8Array; type: PictureType } | null> {
  if (!PICTURE_NAME.test(picture)) return null;
  const blob = await request<Blob | undefined>("readonly", (store) => store.get(picture)).catch(() => undefined);
  if (!blob) return null;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const type = pictureType(bytes);
  return type ? { bytes, type } : null;
}

const urls = new Map<string, string>();

/** Where the page can draw a stored picture from, or null when there is none. One object URL per picture, for the life of the page. */
export async function pictureUrl(picture: string): Promise<string | null> {
  const known = urls.get(picture);
  if (known) return known;
  if (!PICTURE_NAME.test(picture)) return null;
  const blob = await request<Blob | undefined>("readonly", (store) => store.get(picture)).catch(() => undefined);
  if (!blob) return null;
  const url = urls.get(picture) ?? URL.createObjectURL(blob);
  urls.set(picture, url);
  return url;
}

/** Forgets every stored picture `keep` does not name: one chosen and then replaced, or chosen in an editor that was cancelled. */
export async function prunePictures(keep: ReadonlySet<string>): Promise<void> {
  const names = await request<IDBValidKey[]>("readonly", (store) => store.getAllKeys()).catch(() => []);
  for (const name of names) {
    if (typeof name !== "string" || keep.has(name)) continue;
    await request("readwrite", (store) => store.delete(name)).catch(() => undefined);
    const url = urls.get(name);
    if (url) {
      URL.revokeObjectURL(url);
      urls.delete(name);
    }
  }
}
