import { describe, expect, it } from "vitest";

import { homeWorldAction, homeWorldNote, readHomeWorld, readUpdate, type KitHomeWorld } from "./kit";

const world = (over: Partial<KitHomeWorld>): KitHomeWorld => ({ status: "stopped", url: null, reason: null, revision: 289, wanted: false, progress: null, ...over });

describe("readHomeWorld", () => {
  it("keeps a ready world's loopback origin", () => {
    expect(readHomeWorld({ status: "ready", url: "http://127.0.0.1:4321/rs2.cgi", revision: 289, wanted: true, progress: null })).toEqual(
      world({ status: "ready", url: "http://127.0.0.1:4321", wanted: true }),
    );
  });

  it("never lets anything but this computer become the game's frame", () => {
    for (const url of ["https://example.com", "http://example.com:4321", "file:///etc/passwd", "javascript:alert(1)", "nope"]) {
      expect(readHomeWorld({ status: "ready", url })?.url, url).toBeNull();
    }
  });

  it("has no address while the world isn't ready", () => {
    expect(readHomeWorld({ status: "starting", url: "http://127.0.0.1:4321" })?.url).toBeNull();
  });

  it("refuses what isn't a world", () => {
    expect(readHomeWorld(null)).toBeNull();
    expect(readHomeWorld({ status: "exploded" })).toBeNull();
    expect(readHomeWorld("ready")).toBeNull();
  });

  it("drops a progress out of range", () => {
    expect(readHomeWorld({ status: "downloading", progress: 7 })?.progress).toBeNull();
    expect(readHomeWorld({ status: "downloading", progress: 0.5 })?.progress).toBe(0.5);
  });
});

describe("the world's state in words", () => {
  it("says what is happening", () => {
    expect(homeWorldNote(null)).toBe("asking the kit…");
    expect(homeWorldNote(world({ status: "downloading", progress: 0.42 }))).toBe("downloading its build… 42%");
    expect(homeWorldNote(world({ status: "failed", reason: "port in use" }))).toBe("didn’t start: port in use");
    expect(homeWorldNote(world({ status: "stopped" }))).toBe("starts when you play on it");
    expect(homeWorldNote(world({ status: "stopped", wanted: true }))).toBe("starting…");
  });

  it("offers a download or a retry only where one helps", () => {
    expect(homeWorldAction(world({ status: "missing" }))).toBe("download");
    expect(homeWorldAction(world({ status: "failed" }))).toBe("retry");
    expect(homeWorldAction(world({ status: "starting" }))).toBeNull();
    expect(homeWorldAction(null)).toBeNull();
  });
});

describe("readUpdate", () => {
  it("keeps the kit's label and tooltip", () => {
    expect(readUpdate({ label: "Update 0.9.6" })).toEqual({ label: "Update 0.9.6" });
    expect(readUpdate({ label: "Restart to Update", title: "Installs when you quit" })).toEqual({ label: "Restart to Update", title: "Installs when you quit" });
  });

  it("shows no button for nothing or nonsense", () => {
    for (const raw of [null, undefined, "Update", 3, {}, { label: "" }, { label: "  " }, { label: 7 }]) expect(readUpdate(raw)).toBeNull();
  });

  it("keeps a long label from taking the bar", () => {
    expect(readUpdate({ label: "x".repeat(500), title: "y".repeat(500) })).toEqual({ label: "x".repeat(40), title: "y".repeat(120) });
  });
});
