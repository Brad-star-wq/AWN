import { AppShell } from '@/components/shell/app-shell';

// The counter screens (customer lookup, buy, redeem) live in the same shell as
// everything else now. Until each is rebuilt to the new layout they keep their
// single-column form, centred, so they still work one-handed on a phone.
export const dynamic = 'force-dynamic';

export default function StoreLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <div className="store-col">{children}</div>
    </AppShell>
  );
}
