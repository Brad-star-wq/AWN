'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

// Sub-navigation inside a nav section (spec: 40px tabs, 8px gap). Inventory and
// Reports each cover more than one page; these tabs are how you move between
// them now that the rail lists sections, not pages.
const SETS = {
  inventory: [
    { href: '/inventory', label: 'All items' },
    { href: '/drafts', label: 'To finish' },
    { href: '/intake', label: 'New intake' },
  ],
  reports: [
    { href: '/reports', label: 'Today' },
    { href: '/eod', label: 'End of day' },
  ],
} as const;

export function SectionTabs({ section }: { section: keyof typeof SETS }) {
  const pathname = usePathname();
  return (
    <div className="tabs" style={{ marginBottom: 14, flexWrap: 'wrap' }}>
      {SETS[section].map((t) => (
        <Link key={t.href} href={t.href} className={pathname === t.href ? 'on' : undefined}>
          {t.label}
        </Link>
      ))}
    </div>
  );
}
