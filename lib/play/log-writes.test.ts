import { describe, expect, it } from "vitest";

import { changesALog } from "./log-writes";

const ORIGIN = "https://zanaris.rs";
const write = (path: string, method = "POST") => changesALog(path, method, ORIGIN);

describe("a request that changes what a log shows", () => {
  it("is a write to the log, its outfits or a clan", () => {
    expect(write("/api/adventurer-log/shows")).toBe(true);
    expect(write("/api/adventurer-log/persona/words", "PUT")).toBe(true);
    expect(write("/api/adventurer-log/blocks", "DELETE")).toBe(true);
    expect(write("/api/outfits/2", "PUT")).toBe(true);
    expect(write("/api/clans/invites")).toBe(true);
    expect(write(`${ORIGIN}/api/adventurer-log/css`)).toBe(true);
  });

  it("is never a read, a check, a report, or somewhere else", () => {
    expect(write("/api/adventurer-log/assets?q=x", "GET")).toBe(false);
    expect(write("/api/adventurer-log/css/check")).toBe(false);
    expect(write("/api/adventurer-log/reports")).toBe(false);
    expect(write("/api/records/start")).toBe(false);
    expect(write("/api/play/view")).toBe(false);
    expect(write("https://elsewhere.example/api/outfits/1", "PUT")).toBe(false);
    expect(write("/api/adventurer-logs/x")).toBe(false);
  });
});
