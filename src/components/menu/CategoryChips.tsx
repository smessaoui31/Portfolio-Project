import Link from "next/link";

/**
 * Menu categories as pills, in a strip that scrolls sideways instead of widening the page.
 * Each link is 44 px tall for the finger; the pill drawn inside keeps its compact look.
 */
export function CategoryChips({ items, className = "" }: { items: { label: string; href: string }[]; className?: string }) {
  return (
    <ul className={`flex gap-2 overflow-x-auto ${className}`}>
      {items.map((item) => (
        <li key={item.href} className="shrink-0">
          <Link href={item.href} className="group flex min-h-11 items-center">
            <span className="whitespace-nowrap rounded-full border border-line-2 px-4 py-1.5 text-sm text-muted-2 transition group-hover:border-fg group-hover:text-fg">
              {item.label}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
