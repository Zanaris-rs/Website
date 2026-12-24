/**
 * The little IRC `/play`'s chat speaks, as pure functions.
 *
 * Zanaris Kit's chat is IRC on SwiftIRC, the network the 2004 community has
 * used for twenty years; a browser cannot open a raw TLS socket, so the page
 * speaks IRC over SwiftIRC's WebSocket port instead (the same one
 * `irc.losthq.rs` uses). Only enough of the protocol to sit in a few channels:
 * register, join, talk, answer PING. Everything that touches a socket lives in
 * the component; this file turns lines into events and back.
 */

export const IRC_WEBSOCKET_URL = "wss://irc.swiftirc.net:4443/";
export const DEFAULT_CHANNELS = ["#Zanaris", "#2004scape", "#LostHQ"] as const;

export type IrcMessage = {
  readonly prefix: string | null;
  readonly command: string;
  readonly params: readonly string[];
};

/** One raw line (no CRLF) -> its parts, or null for a blank line. */
export function parseLine(line: string): IrcMessage | null {
  let rest = line.replace(/\r?\n$/, "");
  if (rest.trim() === "") return null;
  if (rest.startsWith("@")) {
    const space = rest.indexOf(" ");
    rest = space < 0 ? "" : rest.slice(space + 1);
  }
  let prefix: string | null = null;
  if (rest.startsWith(":")) {
    const space = rest.indexOf(" ");
    if (space < 0) return null;
    prefix = rest.slice(1, space);
    rest = rest.slice(space + 1);
  }
  const params: string[] = [];
  let command = "";
  while (rest.length > 0) {
    rest = rest.replace(/^ +/, "");
    if (rest === "") break;
    if (command === "") {
      const space = rest.indexOf(" ");
      command = (space < 0 ? rest : rest.slice(0, space)).toUpperCase();
      rest = space < 0 ? "" : rest.slice(space + 1);
      continue;
    }
    if (rest.startsWith(":")) {
      params.push(rest.slice(1));
      break;
    }
    const space = rest.indexOf(" ");
    params.push(space < 0 ? rest : rest.slice(0, space));
    rest = space < 0 ? "" : rest.slice(space + 1);
  }
  if (command === "") return null;
  return { prefix, command, params };
}

/** `nick!user@host` -> `nick`. */
export function nickOf(prefix: string | null): string {
  if (!prefix) return "";
  const bang = prefix.indexOf("!");
  return bang < 0 ? prefix : prefix.slice(0, bang);
}

/**
 * A nick IRC will take: letters, digits and `_-[]\`^{}|`, not starting with a
 * digit or `-`, at most 30. A game name like `Bob Smith` becomes `Bob_Smith`.
 */
export function ircNick(name: string): string | null {
  const cleaned = name.trim().replace(/\s+/g, "_").replace(/[^A-Za-z0-9_\-[\]\\`^{}|]/g, "");
  const trimmed = cleaned.replace(/^[0-9-]+/, "").slice(0, 30);
  return trimmed === "" ? null : trimmed;
}

/** Text a person typed -> one line safe to send: no CR, LF or NUL, at most 400 bytes' worth. */
export function cleanText(text: string): string {
  return text.replace(/[\r\n\0]/g, " ").trim().slice(0, 400);
}

export type ChatEvent =
  | { readonly kind: "registered"; readonly nick: string }
  | { readonly kind: "message"; readonly channel: string; readonly from: string; readonly text: string; readonly action: boolean }
  | { readonly kind: "joined"; readonly channel: string; readonly who: string }
  | { readonly kind: "parted"; readonly channel: string; readonly who: string }
  | { readonly kind: "names"; readonly channel: string; readonly names: readonly string[] }
  | { readonly kind: "nickInUse" }
  | { readonly kind: "notice"; readonly text: string }
  | { readonly kind: "pong"; readonly reply: string }
  | { readonly kind: "error"; readonly text: string };

/** What a parsed line means to the chat pane, or null for anything it ignores. */
export function eventFor(message: IrcMessage, me: string): ChatEvent | null {
  const p = message.params;
  switch (message.command) {
    case "PING":
      return { kind: "pong", reply: `PONG :${p[0] ?? ""}` };
    case "001":
      return { kind: "registered", nick: p[0] ?? me };
    case "433":
      return { kind: "nickInUse" };
    case "PRIVMSG": {
      const target = p[0] ?? "";
      if (!target.startsWith("#")) return null;
      const text = p[1] ?? "";
      const action = /^\u0001ACTION .*\u0001?$/.test(text);
      return {
        kind: "message",
        channel: target,
        from: nickOf(message.prefix),
        text: stripFormatting(action ? text.replace(/^\u0001ACTION /, "").replace(/\u0001$/, "") : text),
        action,
      };
    }
    case "JOIN":
      return { kind: "joined", channel: p[0] ?? "", who: nickOf(message.prefix) };
    case "PART":
      return { kind: "parted", channel: p[0] ?? "", who: nickOf(message.prefix) };
    case "353":
      return { kind: "names", channel: p[2] ?? "", names: (p[3] ?? "").split(" ").filter(Boolean).map((n) => n.replace(/^[~&@%+]+/, "")) };
    case "NOTICE":
      return { kind: "notice", text: stripFormatting(p[1] ?? "") };
    case "ERROR":
      return { kind: "error", text: p[0] ?? "Disconnected" };
    default:
      return null;
  }
}

/** mIRC colours, bold, underline and reset codes, removed. */
export function stripFormatting(text: string): string {
  return text.replace(/\u0003(\d{1,2}(,\d{1,2})?)?/g, "").replace(/[\u0002\u000f\u0016\u001d\u001f]/g, "");
}

export function registerLines(nick: string): string[] {
  return [`NICK ${nick}`, `USER ${nick.slice(0, 10)} 0 * :Zanaris`];
}

export function joinLine(channels: readonly string[]): string {
  return `JOIN ${channels.join(",")}`;
}

export function sayLine(channel: string, text: string): string {
  return `PRIVMSG ${channel} :${cleanText(text)}`;
}
