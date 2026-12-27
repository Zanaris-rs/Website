import type { Metadata } from "next";

import Clarifications from "@/components/rules/Clarifications";
import { colourClass } from "@/components/site/colour";
import Frame from "@/components/site/Frame";
import frame from "@/components/site/Frame.module.css";
import Panel from "@/components/site/Panel";
import TitleBox from "@/components/site/TitleBox";

export const metadata: Metadata = {
  title: "Rules",
  description:
    "The twelve original rules of conduct, and what they mean on Zanaris.",
};

/**
 * What the twelve rules mean here. The rules themselves are 2004's and live at
 * `/rules/original`; this page is the clarifications a 2004 rules page could
 * not have, because the things it has to rule on did not exist yet.
 */
export default function Rules() {
  return (
    <Frame>
      <TitleBox title="Rules" />

      <Panel align="left">
        <Clarifications
          link={(href, text, tone) => (
            <a href={href} className={tone === "red" ? colourClass.red : frame.link}>
              {text}
            </a>
          )}
        />
      </Panel>
    </Frame>
  );
}
