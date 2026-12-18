import { AppShell } from '@/components/shell/app-shell';

// Every page here is dynamic (reads live DB state) and owner-gated; the shell
// does the gate, the nav and the top bar.
export const dynamic = 'force-dynamic';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
