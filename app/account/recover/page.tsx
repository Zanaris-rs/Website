import type { Metadata } from "next";

import RecoverForm from "@/components/account/RecoverForm";
import Frame from "@/components/site/Frame";

export const metadata: Metadata = {
  title: "Choose a new password",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * Where a recovery email's link lands. It keeps its own page rather than
 * opening in the app (`lib/play/entry.ts`): the token is in the address's
 * fragment, and the app would neither keep it nor should it save the address
 * in its layout.
 */
export default function Recover() {
  return (
    <Frame>
      <RecoverForm />
    </Frame>
  );
}
