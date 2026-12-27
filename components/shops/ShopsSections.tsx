import TitleBox from "@/components/site/TitleBox";

const SECTIONS = [
  { key: "shops", href: "/shops", text: "Every shop" },
  { key: "items", href: "/shops/items", text: "Find an item" },
  { key: "about", href: "/shops/about", text: "How prices work" },
] as const;

/**
 * The shop pages' own nav, in the box that names the page — the shape the
 * economy census uses (`EconomySections`), so the two reference sections read
 * as siblings. On a single shop's page the box carries the shop's name and
 * nothing is "current".
 */
export default function ShopsSections({
  title = "Shops",
  current,
}: {
  title?: string;
  current?: (typeof SECTIONS)[number]["key"];
}) {
  return (
    <TitleBox
      title={title}
      width="min(420px, 100%)"
      links={SECTIONS.map((section) => ({
        href: section.href,
        text: section.text,
        current: section.key === current,
      }))}
    />
  );
}
