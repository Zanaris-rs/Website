import { describe, expect, it } from "vitest";

import { cleanText, eventFor, ircNick, nickOf, parseLine, sayLine, stripFormatting } from "./irc";

describe("parseLine", () => {
  it("splits prefix, command and params", () => {
    expect(parseLine(":bob!b@host PRIVMSG #Zanaris :hello there")).toEqual({
      prefix: "bob!b@host",
      command: "PRIVMSG",
      params: ["#Zanaris", "hello there"],
    });
  });

  it("drops message tags and handles no prefix", () => {
    expect(parseLine("@time=x PING :irc.swiftirc.net")).toEqual({ prefix: null, command: "PING", params: ["irc.swiftirc.net"] });
  });

  it("ignores blanks", () => {
    expect(parseLine("")).toBeNull();
    expect(parseLine("   ")).toBeNull();
  });
});

describe("eventFor", () => {
  it("answers ping", () => {
    expect(eventFor(parseLine("PING :abc")!, "me")).toEqual({ kind: "pong", reply: "PONG :abc" });
  });

  it("reads channel messages and actions", () => {
    expect(eventFor(parseLine(":al!a@h PRIVMSG #Zanaris :\u0001ACTION waves\u0001")!, "me")).toEqual({
      kind: "message",
      channel: "#Zanaris",
      from: "al",
      text: "waves",
      action: true,
    });
  });

  it("ignores private messages", () => {
    expect(eventFor(parseLine(":al!a@h PRIVMSG me :psst")!, "me")).toBeNull();
  });

  it("reads names with modes stripped", () => {
    expect(eventFor(parseLine(":srv 353 me = #Zanaris :@op +voice plain")!, "me")).toEqual({
      kind: "names",
      channel: "#Zanaris",
      names: ["op", "voice", "plain"],
    });
  });
});

describe("helpers", () => {
  it("nickOf", () => expect(nickOf("a!b@c")).toBe("a"));
  it("ircNick turns a game name into a nick", () => {
    expect(ircNick("Bob Smith")).toBe("Bob_Smith");
    expect(ircNick("123abc")).toBe("abc");
    expect(ircNick("!!!")).toBeNull();
  });
  it("cleanText can never inject a second command", () => {
    expect(sayLine("#Zanaris", "hi\r\nQUIT :bye")).toBe("PRIVMSG #Zanaris :hi  QUIT :bye");
    expect(cleanText("x".repeat(600))).toHaveLength(400);
  });
  it("strips mIRC formatting", () => expect(stripFormatting("\u000304,01red\u000f \u0002bold")).toBe("red bold"));
});
