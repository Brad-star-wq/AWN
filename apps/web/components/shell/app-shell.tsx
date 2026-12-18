import Link from 'next/link';
import { requireOwner } from '@/lib/server/auth';
import { getAttributionQueue, countPendingItems } from '@/lib/server/queries';
import { AttributionInbox } from '@/components/redemptions/attribution-inbox';
import { InstallHint } from '@/components/pwa/install-hint';
import { NavRail, TabBar, TopBarTitle } from './nav';

function initials(email: string | undefined): string {
  const name = (email ?? '').split('@')[0] ?? '';
  const parts = name.split(/[._-]+/).filter(Boolean);
  const letters = parts.length >= 2 ? parts[0]![0]! + parts[1]![0]! : name.slice(0, 2);
  return letters.toUpperCase() || 'ME';
}

/**
 * The one app shell (spec §4), shared by every signed-in screen.
 *
 *   wide:  [ 84px rail ][ 56px top bar            ]
 *                       [ page (the only scroller) ]
 *   phone: [ top bar ] [ page ] [ bottom tab bar ]
 *
 * The top bar carries the two things that must be visible from everywhere: the
 * "redemptions to assign" alert (it is time-sensitive, so it does not live on a
 * page you have to visit) and the signed-in owner.
 */
export async function AppShell({ children }: { children: React.ReactNode }) {
  const user = await requireOwner();
  const [queue, pendingItems] = await Promise.all([getAttributionQueue(), countPendingItems()]);
  const counts = { pendingItems };

  return (
    <div className="shell">
      <NavRail counts={counts} />
      <div className="shell-col">
        <header className="topbar">
          <TopBarTitle />
          <div className="topbar-spacer" />
          <AttributionInbox initial={queue} variant="bar" />
          <Link href="/settings" className="staff" title={user.email ?? 'Settings'} aria-label="Account and settings">
            <span className="ini">{initials(user.email)}</span>
          </Link>
        </header>
        <main className="shell-main">{children}</main>
        <TabBar counts={counts} />
      </div>
      <InstallHint />
    </div>
  );
}
