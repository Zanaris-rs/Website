import { LOSTCITY_SITE_URL, SOURCE_URL } from "@/lib/site";

import { colourClass } from "./colour";
import DisclaimerText from "./DisclaimerText";
import frame from "./Frame.module.css";
import Panel from "./Panel";
import styles from "./Site.module.css";
import StoneButton from "./StoneButton";
import TitleBox from "./TitleBox";

/**
 * The front door. `/` is this page, as it is on Lost City, so that anyone who
 * arrives from a link reads what this is before they read anything else: a
 * rehost of somebody else's open-source server, with no connection to Jagex
 * and nothing for sale — and, because it is their work, where to go if you
 * want to help.
 *
 * `/disclaimer` renders the same component with a way back to the main menu.
 */
export default function Disclaimer({ menuLink }: { menuLink: boolean }) {
  return (
    <>
      <TitleBox title="Non-Affiliation Disclaimer" menu={menuLink} />

      <Panel align="left" className={styles.disclaimerPanel}>
        <DisclaimerText c={{ lead: styles.lead, green: colourClass.green, red: colourClass.red, link: frame.linkGreen, rule: styles.rule }} />

        <div className={styles.buttons}>
          <StoneButton href="/title" variant="red">
            I Understand
          </StoneButton>
          <StoneButton href={LOSTCITY_SITE_URL} variant="grey">
            Lost City
          </StoneButton>
          <StoneButton href={SOURCE_URL} variant="grey">
            Our Fork
          </StoneButton>
        </div>
      </Panel>
    </>
  );
}
