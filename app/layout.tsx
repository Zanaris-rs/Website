import type { Metadata } from "next";

import { siteUrl } from "@/lib/site-url";

import "./globals.css";

export const metadata: Metadata = {
  metadataBase: siteUrl(),
  // Every page below sets a bare title and gets the suffix from the template;
  // a page that wants the whole tab to itself (the disclaimer, the title
  // screen) sets `title: { absolute: … }`. Nothing hardcodes " | Zanaris"
  // any more, because a template plus a hardcoded suffix doubles it.
  title: { default: "Zanaris", template: "%s | Zanaris" },
  description:
    "A free Lost City (2004scape) server. Play RuneScape as it was in 2004, in your browser.",
  // Link previews: a page with a card (`lib/og/card.tsx`) shows it large, as
  // Discord and the rest only do when they are told to. A page that sets its
  // own `twitter` replaces this, so those say it again.
  twitter: { card: "summary_large_image" },
};

/*
 * There is no `viewport` export any more, on purpose. The site used to pin the
 * layout viewport to 600px so that phones scaled the whole 2004 column down
 * instead of clipping it; the frame is fluid now (`components/site/Frame.tsx`)
 * and every page reflows, so Next's default `width=device-width,
 * initial-scale=1` is the right tag.
 */

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
