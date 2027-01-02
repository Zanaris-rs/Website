import { describe, expect, it } from "vitest";

import { nextStep, progressKey, readCarried, readProgress, writeCarried, writeProgress, writeProgressAll } from "./progress";

describe("quest step ticks", () => {
  it("keeps each quest's ticks apart", () => {
    expect(progressKey("cook")).not.toBe(progressKey("dragon"));
  });

  it("reads step numbers back as indices, dropping what the guide no longer has", () => {
    expect([...readProgress("[1,3,9]", 5)].sort()).toEqual([0, 2]);
    expect(readProgress(null, 5).size).toBe(0);
    expect(readProgress("not json", 5).size).toBe(0);
    expect(readProgress('{"a":1}', 5).size).toBe(0);
    expect(readProgress('[0,1.5,"2",2]', 5)).toEqual(new Set([1]));
  });

  it("writes ticks as sorted step numbers, and nothing once none are left", () => {
    expect(writeProgress(new Set([2]), 0, true)).toBe("[1,3]");
    expect(writeProgress(new Set([0, 2]), 2, false)).toBe("[1]");
    expect(writeProgress(new Set([0]), 0, false)).toBeNull();
  });

  it("ticks several steps at once, as \"I already have all of these\" does", () => {
    expect(writeProgressAll(new Set([4]), [0, 1, 2], true)).toBe("[1,2,3,5]");
    expect(writeProgressAll(new Set([0, 1]), [0, 1], false)).toBeNull();
  });

  it("knows where you are: the first step not ticked", () => {
    expect(nextStep(new Set(), 3)).toBe(0);
    expect(nextStep(new Set([0, 2]), 3)).toBe(1);
    expect(nextStep(new Set([0, 1, 2]), 3)).toBe(-1);
  });
});

describe("the shopping list's ticks", () => {
  it("keeps only the items the guide still lists, by id", () => {
    expect([...readCarried("[960,1539,4151]", [960, 1539, 2347])]).toEqual([960, 1539]);
    expect(readCarried("not json", [960]).size).toBe(0);
    expect(readCarried(null, [960]).size).toBe(0);
  });

  it("stores ticks sorted, and nothing once none is left", () => {
    expect(writeCarried(new Set([1539]), 960, true)).toBe("[960,1539]");
    expect(writeCarried(new Set([960]), 960, false)).toBeNull();
  });
});
