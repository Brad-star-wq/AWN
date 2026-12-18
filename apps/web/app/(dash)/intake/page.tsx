import Link from 'next/link';
import { Zap } from 'lucide-react';
import { requireOwner } from '@/lib/server/auth';
import { getIntakeOptions } from '@/lib/server/intake-options';
import { DashHeader } from '@/components/shell/dash-header';
import { SectionTabs } from '@/components/shell/section-tabs';
import { FinishIntakeForm } from '@/components/drafts/finish-intake-form';

export const dynamic = 'force-dynamic';

// Regular intake — the full canonical item form (same component as Drafts'
// Finish). The other dashboard entry point, Quick intake (the tap-to-increment
// flow), is one tap away below.
export default async function IntakePage() {
  await requireOwner();
  const options = await getIntakeOptions();
  return (
    <div className="page">
      <SectionTabs section="inventory" />
      <DashHeader eyebrow="Dashboard" title="New intake" sub="Take in one item with full detail" />
      <Link
        href="/store"
        className="mb-4 inline-flex items-center gap-2 rounded bg-accent-soft px-[14px] py-[10px] font-display text-[14px] font-semibold text-accent"
      >
        <Zap size={15} /> Quick intake — fast tap flow for multiple items →
      </Link>
      <FinishIntakeForm asPage options={options} />
    </div>
  );
}
