import TitleBox from "@/components/site/TitleBox";

const SECTIONS = [
  { key: "offers", href: "/market", text: "Offers" },
  { key: "post", href: "/market/post", text: "Post an offer" },
  { key: "mine", href: "/market/mine", text: "Your offers" },
  { key: "about", href: "/market/about", text: "How it works" },
] as const;

/**
 * The market pages' own nav, in the box that names the page, the shape the
 * shops and the economy use. On an item's page the box carries the item's
 * name and nothing is "current".
 */
export default function MarketSections({ title = "Market", current }: { title?: string; current?: (typeof SECTIONS)[number]["key"] }) {
  return (
    <TitleBox
      title={title}
      width="min(460px, 100%)"
      links={SECTIONS.map((section) => ({ href: section.href, text: section.text, current: section.key === current }))}
    />
  );
}
