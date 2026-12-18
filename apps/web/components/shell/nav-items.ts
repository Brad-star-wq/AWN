import { ArrowLeftRight, Ticket, Archive, Users, BarChart3, Settings, type LucideIcon } from 'lucide-react';

// The one nav list, used by the desktop rail and the phone tab bar so the two
// never drift. Only destinations that exist are listed: Register and Consign
// from the mockups are added when those features are built, not before.
export type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Other path prefixes that belong to this section (keeps the item lit). */
  also?: string[];
  /** Which live count, if any, to badge this item with. */
  count?: 'pendingItems';
};

export const NAV: NavItem[] = [
  { href: '/store', label: 'Buy', icon: ArrowLeftRight, also: ['/store/buy'] },
  { href: '/redeem', label: 'Redeem', icon: Ticket, also: ['/store/redeem'] },
  { href: '/inventory', label: 'Inventory', icon: Archive, also: ['/drafts', '/intake'], count: 'pendingItems' },
  { href: '/customers', label: 'Customers', icon: Users },
  { href: '/reports', label: 'Reports', icon: BarChart3, also: ['/eod'] },
];

// Settings sits at the foot of the rail on wide screens; on phones it is reached
// from the owner badge in the top bar, so the tab bar stays at five items.
export const SETTINGS: NavItem = { href: '/settings', label: 'Settings', icon: Settings };

// Longest-prefix wins, so /store/redeem lights Redeem (not Buy, whose href is a
// prefix of it).
export function activeHref(pathname: string): string | null {
  let best: { href: string; len: number } | null = null;
  for (const item of [...NAV, SETTINGS]) {
    for (const prefix of [item.href, ...(item.also ?? [])]) {
      if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
        if (!best || prefix.length > best.len) best = { href: item.href, len: prefix.length };
      }
    }
  }
  return best?.href ?? null;
}

/** The section name shown in the top bar. */
export function sectionTitle(pathname: string): string {
  const href = activeHref(pathname);
  return [...NAV, SETTINGS].find((n) => n.href === href)?.label ?? 'AWN Resale';
}
