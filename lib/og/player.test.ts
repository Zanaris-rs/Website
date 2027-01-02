import { beforeEach, describe, expect, it, vi } from "vitest";

// `server-only` throws outside a React Server build; the test is the server.
vi.mock("server-only", () => ({}));

const { look } = vi.hoisted(() => ({ look: { current: null as unknown } }));

// Every read comes back empty: no hiscore rows, no timeline lines.
vi.mock("@/lib/db", () => ({ query: vi.fn(async () => []) }));
vi.mock("@/lib/adventurer-log/page-data", () => ({ logLook: vi.fn(async () => look.current) }));
vi.mock("@/lib/adventurer-log/queries", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/adventurer-log/queries")>()),
  parseLog: () => ({
    result: "ok",
    username: "fish_eye",
    greeting: "",
    greetingColour: null,
    hiddenParts: 0,
    hiddenCategories: 0,
  }),
}));

import { defaultLook } from "@/lib/chathead/validate";

import { playerCard } from "./player";

/**
 * The card's chathead follows the log: a player who never saved a look is
 * drawn with the new-character face the log shows them, not left out.
 */
describe("playerCard's chathead", () => {
  beforeEach(() => {
    look.current = null;
  });

  it("draws the new-character face for a player with no saved look", async () => {
    const card = await playerCard("fish_eye");
    expect(card?.head).toMatch(/^data:image\/png;base64,/);
    expect(card?.headFailed).toBe(false);
  });

  it("draws the same face as a saved new-character look", async () => {
    const none = await playerCard("fish_eye");
    look.current = defaultLook(0);
    const saved = await playerCard("fish_eye");
    expect(none?.head).toBe(saved?.head);
  });
});
