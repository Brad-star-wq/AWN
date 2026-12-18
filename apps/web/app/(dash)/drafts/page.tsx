import { listDrafts } from '@/lib/server/queries';
import { DraftsTable } from '@/components/drafts/drafts-table';
import { DashHeader } from '@/components/shell/dash-header';
import { SectionTabs } from '@/components/shell/section-tabs';

export default async function DraftsPage() {
  const drafts = await listDrafts('all');
  return (
    <div className="page">
      <SectionTabs section="inventory" />
      <DashHeader eyebrow="Dashboard" title="Drafts" sub="Finish each item, then push it to the catalog" />
      <DraftsTable drafts={drafts} />
    </div>
  );
}
