'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { NAV, SETTINGS, activeHref, sectionTitle, type NavItem } from './nav-items';

export type NavCounts = { pendingItems: number };

function Count({ item, counts }: { item: NavItem; counts: NavCounts }) {
  const n = item.count ? counts[item.count] : 0;
  if (!n) return null;
  return <span className="nav-count" aria-label={`${n} waiting`}>{n > 99 ? '99+' : n}</span>;
}

/** Left navigation rail — wide screens (spec §4: 84px, 70px items, 12px labels). */
export function NavRail({ counts }: { counts: NavCounts }) {
  const active = activeHref(usePathname());
  const item = (n: NavItem) => (
    <Link key={n.href} href={n.href} className={`rail-item${active === n.href ? ' on' : ''}`} aria-current={active === n.href ? 'page' : undefined}>
      <n.icon size={20} strokeWidth={1.8} />
      {n.label}
      <Count item={n} counts={counts} />
    </Link>
  );
  return (
    <nav className="rail" aria-label="Main">
      {NAV.map(item)}
      <div className="rail-spacer" />
      {item(SETTINGS)}
    </nav>
  );
}

/** Bottom tab bar — phones. Same five destinations, thumb-reachable. */
export function TabBar({ counts }: { counts: NavCounts }) {
  const active = activeHref(usePathname());
  return (
    <nav className="tabbar" aria-label="Main">
      {NAV.map((n) => (
        <Link key={n.href} href={n.href} className={`tab-item${active === n.href ? ' on' : ''}`} aria-current={active === n.href ? 'page' : undefined}>
          <n.icon size={20} strokeWidth={1.8} />
          {n.label}
          <Count item={n} counts={counts} />
        </Link>
      ))}
    </nav>
  );
}

/** The section name on the left of the top bar. */
export function TopBarTitle() {
  return <div className="topbar-title">{sectionTitle(usePathname())}</div>;
}
