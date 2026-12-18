import { listInventory } from '@/lib/server/queries';
import { DashHeader } from '@/components/shell/dash-header';
import { SectionTabs } from '@/components/shell/section-tabs';
import { InventoryTable } from '@/components/inventory/inventory-table';

export default async function InventoryPage() {
  const items = await listInventory();

  return (
    <div className="page">
      <SectionTabs section="inventory" />
      <DashHeader eyebrow="Dashboard" title="Inventory" sub="Everything taken in, with its listing price and channel" />
      <InventoryTable items={items} />
      <p className="hint" style={{ marginTop: 12 }}>
        Edit opens the full item form. Sold/in-stock tracking arrives with the Square sync.
      </p>
    </div>
  );
}
