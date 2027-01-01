import type { Metadata } from "next";

import ForgotPasswordForm from "@/components/account/ForgotPasswordForm";
import Frame from "@/components/site/Frame";
import { mailConfigured } from "@/lib/mail/resend";

export const metadata: Metadata = {
  title: "Forgotten password",
  description: "Get a link by email to choose a new password for your Zanaris account.",
};

/** Dynamic so that switching mail on in the environment shows at once. */
export const dynamic = "force-dynamic";

export default function ForgotPassword() {
  return (
    <Frame>
      <ForgotPasswordForm mail={mailConfigured()} />
    </Frame>
  );
}
