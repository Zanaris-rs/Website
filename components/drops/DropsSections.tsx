import TitleBox from "@/components/site/TitleBox";

const SECTIONS = [
  { key: "monsters", href: "/drops", text: "Every monster" },
  { key: "items", href: "/drops/items", text: "Find an item" },
] as const;

/**
 * The drop pages' own nav, in the box that names the page, as the shop pages
 * have it (`ShopsSections`). On one monster's page the box carries its name
 * and nothing is "current".
 */
export default function DropsSections({ title = "Drop tables", current }: { title?: string; current?: (typeof SECTIONS)[number]["key"] }) {
  return <TitleBox title={title} width="min(420px, 100%)" links={SECTIONS.map((section) => ({ href: section.href, text: section.text, current: section.key === current }))} />;
}
