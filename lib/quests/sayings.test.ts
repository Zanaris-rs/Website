import { describe, expect, it } from "vitest";

import { fold, literals } from "../../scripts/quests-sayings";

describe("reading what the scripts say", () => {
  it("finds each string, with quotes inside an interpolation kept in it, and skips comments", () => {
    const source = [
      '~chatnpc("<p,angry>I will not tolerate such insults.. Guards, kill <text_gender("him", "her")>!");',
      '~chatplayer("<p,neutral>I\'ve some information"); // "not this"',
      '/* "nor this" */ @multi2("Yes \\"please\\"", a, "No", b);',
    ].join("\n");
    expect(literals(source)).toEqual(['<p,angry>I will not tolerate such insults.. Guards, kill <text_gender("him", "her")>!', "<p,neutral>I've some information", 'Yes "please"', "No"]);
  });

  it("folds away what the game draws rather than says", () => {
    expect(fold("<p,angry>Why... you|@dbl@-- The Captain is angry --@bla@|Guards!")).toBe("why... you -- the captain is angry -- guards!");
    expect(fold("It’s <col=ff0000>red</col>")).toBe("it's red");
  });
});
