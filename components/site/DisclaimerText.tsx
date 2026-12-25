import {
  GAME_VERSION,
  JAGEX_URL,
  LOSTCITY_DISCORD_URL,
  LOSTCITY_FORUMS_URL,
  LOSTCITY_SITE_URL,
  LOSTCITY_URL,
  SITE_NAME,
  SOURCE_URL,
} from "@/lib/site";

/** The class names each look draws the words with. */
export type DisclaimerClasses = { lead?: string; green?: string; red?: string; link?: string; rule?: string };

/**
 * The words of the non-affiliation disclaimer, once: the site's page draws
 * them in its stone panel, the app in its arrival sheet. Every link opens
 * another site.
 *
 * `newTab`: every link opens in a new browser tab (the app's copy, which
 * must never take the window, and the game in it, away).
 */
export default function DisclaimerText({ c, newTab = false }: { c: DisclaimerClasses; newTab?: boolean }) {
  const away = newTab ? { target: "_blank", rel: "noopener" } : {};
  return (
    <>
      <div className={c.lead}>
        This is a{" "}
        <b className={c.green}>
          free, open-source, community-run project
        </b>
        , with the goal of preserving a moment in time for posterity.
      </div>

      <p>
        {SITE_NAME} runs the open-source <b>Lost City</b> server, written from
        scratch by{" "}
        <a href={LOSTCITY_URL} className={c.link} {...away}>
          the Lost City team
        </a>{" "}
        after many hours of research. We are a rehost of their work, not its
        authors; our fork is at{" "}
        <a href={SOURCE_URL} className={c.link} {...away}>
          github.com/Zanaris-rs
        </a>{" "}
        and everything you see is transparently open source (MIT).
      </p>

      <p>
        If you want to help, the Lost City project is where the work happens
        and where contributions belong, not here:{" "}
        <a href={LOSTCITY_SITE_URL} className={c.link} {...away}>
          Lost City website
        </a>
        ,{" "}
        <a href={LOSTCITY_URL} className={c.link} {...away}>
          Source code on GitHub
        </a>
        ,{" "}
        <a href={LOSTCITY_DISCORD_URL} className={c.link} {...away}>
          Discord
        </a>
        ,{" "}
        <a href={LOSTCITY_FORUMS_URL} className={c.link} {...away}>
          Forums
        </a>
        .
      </p>
      <p>
        Our own repositories hold only the changes needed to run this rehost.
      </p>

      <p>
        {SITE_NAME} is not affiliated with, endorsed by, or authorized by{" "}
        <a href={JAGEX_URL} className={c.link} {...away}>
          Jagex Ltd.
        </a>{" "}
        RuneScape and the game assets are the property of Jagex Ltd.
      </p>

      <p>
        <b className={c.red}>
          You <em>cannot</em> play Old School RuneScape here, buy RuneScape
          gold, or access any of the official game&apos;s services!
        </b>
      </p>

      <p>
        <b className={c.red}>
          As a reminder: never use the same passwords between any online
          service.
        </b>
      </p>

      <hr className={c.rule} />

      <p>
        <b className={c.green}>What version of the game is this?</b>
        <br />
        Currently {GAME_VERSION.date} (revision {GAME_VERSION.revision}).
      </p>

      <p>
        <b className={c.green}>How do I pay for membership?</b>
        <br />
        You don&apos;t! $0/lifetime, this project exists to preserve and share
        history for all. The distinction between &quot;f2p&quot; and
        &quot;p2p&quot; is for historical context and preservation, not for
        profit.
      </p>

      <hr className={c.rule} />

      <p>
        There are many ways to help if you&apos;re interested! Researching,
        developing, or even sharing your memories with us.
      </p>
    </>
  );
}
