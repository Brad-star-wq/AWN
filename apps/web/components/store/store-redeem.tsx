'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Check } from 'lucide-react';
import { redeemCredit, cancelRedeemHold } from '@/lib/actions';
import { formatCents } from '@/lib/money';
import { MoneyKeypad } from '@/components/store/money-keypad';
import type { CustomerPick } from '@/lib/types';

function initials(name: string) {
  return name.split(/\s+/).map((p) => p[0]).join('').slice(0, 2).toUpperCase();
}

// App-first redeem: the flow starts here in the app (customer + amount) and the
// keypad is hard-capped at the AVAILABLE credit (balance minus live holds). On
// confirm we place a HOLD — nothing is deducted yet. The owner rings the matching
// "Other" tender on Square, and the webhook deducts once when that payment
// arrives. If Square was rung first, the action assigns that waiting payment
// straight away ('matched') and the balance shown is already the new one.
export function StoreRedeem({ customer }: { customer: CustomerPick }) {
  const router = useRouter();
  const [cents, setCents] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{
    amountCents: number;
    balanceCents: number;
    status: 'held' | 'matched';
    holdId?: string;
  } | null>(null);
  const [cancelled, setCancelled] = useState(false);

  async function confirm() {
    if (cents <= 0) return;
    setError('');
    setBusy(true);
    const res = await redeemCredit({ customerId: customer.id, amountCents: cents });
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setDone({
      amountCents: cents,
      balanceCents: res.balanceCents,
      status: res.status,
      ...(res.holdId ? { holdId: res.holdId } : {}),
    });
  }

  async function cancelHold() {
    if (!done?.holdId || busy) return;
    setError('');
    setBusy(true);
    const res = await cancelRedeemHold(done.holdId);
    setBusy(false);
    if (!res.ok) return setError(res.error);
    setCancelled(true);
  }

  if (done && cancelled) {
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', gap: 8 }}>
        <div style={{ fontFamily: 'var(--ui)', fontWeight: 600, fontSize: 16 }}>Redemption cancelled</div>
        <div className="sub">Nothing was deducted from {customer.displayName}’s credit.</div>
        <button className="pri" style={{ maxWidth: 240, marginTop: 18 }} onClick={() => router.push('/store')}>Done</button>
      </div>
    );
  }

  if (done) {
    const matched = done.status === 'matched';
    return (
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: 24, textAlign: 'center', gap: 8 }}>
        <div style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--accent-soft)', color: 'var(--accent)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Check size={28} />
        </div>
        <div style={{ fontFamily: 'var(--ui)', fontWeight: 600, fontSize: 16, marginTop: 6 }}>
          {matched ? `Redeemed ${formatCents(done.amountCents)}` : `Holding ${formatCents(done.amountCents)}`}
        </div>
        <div className="sub">
          {matched ? `${customer.displayName}’s balance is now` : `${customer.displayName}’s balance stays at`}
        </div>
        <div className="num" style={{ fontSize: 16, fontWeight: 700, color: 'var(--accent)' }}>{formatCents(done.balanceCents)}</div>
        {matched ? (
          <div className="instruction" style={{ maxWidth: 320, marginTop: 16, textAlign: 'left' }}>
            Matched to the <b>{formatCents(done.amountCents)}</b> payment already rung on Square. Nothing else to do.
          </div>
        ) : (
          <div className="instruction" style={{ maxWidth: 320, marginTop: 16, textAlign: 'left' }}>
            Now ring this sale on Square and take <b>{formatCents(done.amountCents)}</b> as the <b>“Other Gift Card or Certificate”</b> (Store Credit) tender. The credit comes off when Square confirms it. If it isn’t rung within 10 minutes, the hold is released and nothing is deducted.
          </div>
        )}
        {error && <div className="err">{error}</div>}
        <button className="pri" style={{ maxWidth: 240, marginTop: 8 }} onClick={() => router.push('/store')}>Done</button>
        {!matched && done.holdId && (
          <button className="link" style={{ fontSize: 14, marginTop: 6 }} disabled={busy} onClick={cancelHold}>
            {busy ? 'Cancelling…' : 'Cancel this redemption'}
          </button>
        )}
      </div>
    );
  }

  // Redeemable now = balance minus anything already held for a Square payment.
  const held = customer.heldCents ?? 0;
  const balance = Math.max(0, customer.balanceCents - held);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
      <div className="bar" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: 16, background: 'var(--surface)', borderBottom: '1px solid var(--line)' }}>
        <span style={{ fontFamily: 'var(--ui)', fontWeight: 600, fontSize: 14 }}>Redeem credit</span>
        <button className="link" style={{ fontSize: 14 }} onClick={() => router.push('/store')}>Cancel</button>
      </div>

      <div style={{ flex: 1, padding: '16px 16px 0' }}>
        <div className="ctx" style={{ marginBottom: 16 }}>
          <span className="ini">{initials(customer.displayName)}</span>
          <span className="nm">{customer.displayName}</span>
          <span className="bal">{held > 0 ? 'available' : 'balance'}<b className="t">{formatCents(balance)}</b></span>
        </div>
        {held > 0 && (
          <p className="hint" style={{ marginTop: -8, marginBottom: 12 }}>
            {formatCents(held)} is on hold for a redemption waiting on Square.
          </p>
        )}

        {balance <= 0 ? (
          <p className="hint" style={{ textAlign: 'center', padding: 24 }}>
            {held > 0 ? 'All of this credit is on hold for a redemption waiting on Square.' : 'No store credit to redeem.'}
          </p>
        ) : (
          <MoneyKeypad cents={cents} onChange={setCents} maxCents={balance} />
        )}
      </div>

      {balance > 0 && (
        <div className="payout">
          <button className="btn" style={{ width: '100%', justifyContent: 'center', marginBottom: 10, padding: 12 }} onClick={() => setCents(balance)}>
            Redeem all · {formatCents(balance)}
          </button>
          {error && <div className="err">{error}</div>}
          <button className="pri" disabled={busy || cents <= 0} onClick={confirm}>
            {busy ? 'Holding…' : `Redeem ${formatCents(cents)}`}
          </button>
        </div>
      )}
    </div>
  );
}
