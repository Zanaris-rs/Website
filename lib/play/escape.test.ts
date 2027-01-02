import { describe, expect, it } from "vitest";

import { escapeStack, focusBack, type EscapeEntry } from "./escape";

/** A stand-in for a DOM element: only `isConnected` matters here. */
function el(connected = true): Element {
  return { isConnected: connected } as unknown as Element;
}

describe("escapeStack", () => {
  it("closes only the one on top", () => {
    const stack = escapeStack();
    const closed: string[] = [];
    stack.push(() => closed.push("look"), null);
    stack.push(() => closed.push("menu"), null);
    expect(stack.escape()).toBe(true);
    expect(closed).toEqual(["menu"]);
  });

  it("does nothing, and says so, when nothing is open", () => {
    expect(escapeStack().escape()).toBe(false);
  });

  it("a held entry uses the key without closing anything under it", () => {
    const stack = escapeStack();
    const closed: string[] = [];
    stack.push(() => closed.push("look"), null);
    stack.push(null, null);
    expect(stack.escape()).toBe(true);
    expect(closed).toEqual([]);
  });

  it("removing one from the middle keeps the order of the rest", () => {
    const stack = escapeStack();
    const closed: string[] = [];
    stack.push(() => closed.push("a"), null);
    const b = stack.push(() => closed.push("b"), null);
    stack.push(() => closed.push("c"), null);
    stack.remove(b);
    stack.escape();
    expect(closed).toEqual(["c"]);
    expect(stack.size).toBe(2);
  });

  it("a window brought to the front takes Escape first", () => {
    const stack = escapeStack();
    const closed: string[] = [];
    const look = stack.push(() => closed.push("look"), null);
    stack.push(() => closed.push("settings"), null);
    stack.raise(look);
    stack.escape();
    expect(closed).toEqual(["look"]);
  });

  it("removing twice is harmless", () => {
    const stack = escapeStack();
    const id = stack.push(() => {}, null);
    expect(stack.remove(id)).not.toBeNull();
    expect(stack.remove(id)).toBeNull();
    expect(stack.size).toBe(0);
  });
});

describe("focusBack", () => {
  const body = el();
  const entry = (opener: Element | null, returnFocus = true): EscapeEntry => ({ id: 1, close: null, opener, returnFocus });

  it("gives the focus back when it fell to the page", () => {
    const opener = el();
    expect(focusBack(entry(opener), body, body)).toBe(opener);
    expect(focusBack(entry(opener), null, body)).toBe(opener);
  });

  it("leaves it where it is when it moved on to something still there", () => {
    expect(focusBack(entry(el()), el(), body)).toBeNull();
  });

  it("gives it back when what had it went with the window", () => {
    const opener = el();
    expect(focusBack(entry(opener), el(false), body)).toBe(opener);
  });

  it("to what had it before, when the opener was the window's own field", () => {
    const before = el();
    const e: EscapeEntry = { id: 1, close: null, opener: el(false), before: [el(false), before, el()], returnFocus: true };
    expect(focusBack(e, body, body)).toBe(before);
  });

  it("not to an opener that is gone, nor when asked not to", () => {
    expect(focusBack(entry(el(false)), body, body)).toBeNull();
    expect(focusBack(entry(el(), false), body, body)).toBeNull();
    expect(focusBack(entry(null), body, body)).toBeNull();
  });
});
