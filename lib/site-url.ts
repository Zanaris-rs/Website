/**
 * The origin every relative URL in a `Metadata` object is resolved against —
 * Open Graph images, canonicals, anything a crawler or a link preview reads.
 * Next warns on every build without it and then guesses `localhost:3000`,
 * which is how a share card ends up pointing at a machine nobody else has.
 *
 * Mail uses it too, and there it is a security property: a link in an email
 * is built from this, never from the request's Host header, or anyone could
 * ask for a recovery link for someone else's account with `Host: evil.example`
 * and have the victim's token mailed to them pointing at a site they control.
 *
 * `SITE_URL` is set on Vercel and documented in `.env.example`; it did nothing
 * until now. The fallback is the real origin rather than a localhost default,
 * so a preview deploy that forgets the variable still produces links that
 * work. A malformed value is ignored rather than failing the build: a typo in
 * an environment variable should not take the whole site down over a link
 * preview.
 */
export function siteUrl(): URL {
  const fallback = "https://zanaris.rs";
  const configured = process.env.SITE_URL?.trim();
  if (!configured) {
    return new URL(fallback);
  }

  try {
    return new URL(configured);
  } catch {
    console.warn(`[site-url] SITE_URL is not a URL; falling back to ${fallback}`);
    return new URL(fallback);
  }
}
