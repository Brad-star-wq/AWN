import { getCustomerPick } from '@/lib/server/queries';
import { DashHeader } from '@/components/shell/dash-header';
import { RedeemFlow } from '@/components/redeem/redeem-flow';

export const dynamic = 'force-dynamic';

export default async function RedeemPage({ searchParams }: { searchParams: Promise<{ customer?: string }> }) {
  const { customer } = await searchParams;
  const initial = customer ? await getCustomerPick(customer) : null;
  return (
    <div className="page">
      <DashHeader
        eyebrow="Dashboard"
        title="Redeem store credit"
        sub="Take a customer’s credit as a Store Credit tender"
      />
      <RedeemFlow initial={initial} />
    </div>
  );
}
