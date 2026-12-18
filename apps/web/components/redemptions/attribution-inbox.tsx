'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Bell, ChevronDown, ChevronUp } from 'lucide-react';
import { formatCents } from '@/lib/money';
import { activityTime } from '@/lib/format';
import { useAttributionQueue } from '@/components/redemptions/use-attribution-queue';
import { AssignModal } from '@/components/redemptions/assign-modal';
import { dismissRedemption } from '@/lib/actions';
import type { RedemptionQueueItem } from '@/lib/types';

/**
 * The live "Redemptions to assign (N)" affordance (Phase D). Unmissable, and it
 * updates without a refresh (Realtime + a 10s poll fallback). Two shells:
 *  • banner — the dashboard Today screen (expands inline to the queue).
 *  • badge  — the compact in-store shell (opens the same queue panel).
 * Each item shows amount + time + location; the primary action is Assign.
 */
export function AttributionInbox({
  initial,
  variant = 'banner',
}: {
  initial: RedemptionQueueItem[];
  variant?: 'banner' | 'badge' | 'bar';
}) {
  const queue = useAttributionQueue(initial);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [assigning, setAssigning] = useState<RedemptionQueueItem | null>(null);
  // Dismiss is two taps on purpose: the first arms it, the second confirms.
  const [dismissArmed, setDismissArmed] = useState<string | null>(null);
  const [dismissing, setDismissing] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const [dismissError, setDismissError] = useState('');

  // Hide a row the moment its dismiss succeeds; the next poll confirms it.
  const items = queue.filter((it) => !dismissed.has(it.id));
  const count = items.length;
  // A redemption rung on Square but left unassigned too long is a gentle watch
  // state (mirrors the engine's UNASSIGNED_TOO_LONG_MS = 30 min).
  const AGING_MS = 30 * 60 * 1000;
  const agingCount = items.filter((it) => Date.now() - Date.parse(it.createdAt) > AGING_MS).length;

  function waited(iso: string): { aging: boolean; label: string } {
    const m = Math.floor((Date.now() - Date.parse(iso)) / 60000);
    const label = m < 1 ? 'just now' : m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${m % 60}m`;
    return { aging: Date.now() - Date.parse(iso) > AGING_MS, label };
  }

  async function dismiss(id: string) {
    if (dismissArmed !== id) {
      setDismissError('');
      setDismissArmed(id);
      return;
    }
    setDismissing(id);
    const res = await dismissRedemption(id);
    setDismissing(null);
    setDismissArmed(null);
    if (!res.ok) return setDismissError(res.error);
    setDismissed((prev) => new Set(prev).add(id));
    router.refresh();
  }

  function onAssigned() {
    setAssigning(null);
    router.refresh(); // pull fresh balances/activity into the server-rendered view
  }

  const list =
    count === 0 ? null : (
      <div className="rowlist" style={{ marginTop: 10 }}>
        {items.map((it) => {
          const w = waited(it.createdAt);
          return (
            <div key={it.id} className="row" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingLeft: 0, paddingRight: 0 }}>
              <span className="num" style={{ fontWeight: 700, color: 'var(--accent)', minWidth: 72 }}>
                {formatCents(it.amountCents)}
              </span>
              <span className="sub" style={{ flex: '1 1 140px' }}>
                {activityTime(it.createdAt)}
                {it.locationId ? ` · ${it.locationId}` : ''}
                {' · '}
                <span style={w.aging ? { color: 'var(--warn)', fontWeight: 600 } : undefined}>
                  waiting {w.label}
                </span>
              </span>
              {dismissArmed === it.id ? (
                <>
                  <button className="btn" onClick={() => setDismissArmed(null)} disabled={dismissing === it.id}>
                    Keep
                  </button>
                  <button className="btn" style={{ color: 'var(--danger)', borderColor: 'var(--danger-line)' }} onClick={() => dismiss(it.id)} disabled={dismissing === it.id}>
                    {dismissing === it.id ? 'Dismissing…' : 'Yes, dismiss'}
                  </button>
                </>
              ) : (
                <>
                  <button className="btn" onClick={() => dismiss(it.id)} title="This payment was Venmo, Zelle, a check, etc. — not store credit">
                    Not store credit
                  </button>
                  <button className="btn primary" onClick={() => setAssigning(it)}>
                    Assign to customer
                  </button>
                </>
              )}
            </div>
          );
        })}
        {dismissError && <div className="err" style={{ marginTop: 8 }}>{dismissError}</div>}
      </div>
    );

  const modal = assigning ? (
    <AssignModal item={assigning} onClose={() => setAssigning(null)} onDone={onAssigned} />
  ) : null;

  // Top-bar variant (the shell): a compact warning-tone button, visible on
  // every screen, that opens the queue in a panel. Nothing renders when the
  // queue is empty.
  if (variant === 'bar') {
    if (count === 0) return null;
    return (
      <>
        <button className="queue-btn" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <Bell size={16} />
          {count} to assign
        </button>
        {open && (
          <>
            <div style={{ position: 'fixed', inset: 0, zIndex: 39 }} onClick={() => setOpen(false)} />
            <div className="queue-pop" role="dialog" aria-label="Redemptions to assign">
              <div style={{ fontWeight: 600 }}>
                {count} redemption{count === 1 ? '' : 's'} to assign
              </div>
              <div className="sub" style={{ marginTop: 2 }}>
                Rung on Square as “Other”. Assign each to a customer, or dismiss it if it wasn’t store credit.
              </div>
              {list}
            </div>
          </>
        )}
        {modal}
      </>
    );
  }

  if (variant === 'badge') {
    if (count === 0) return null;
    return (
      <>
        <button
          className="card"
          onClick={() => setOpen((v) => !v)}
          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '12px 14px', border: '1px solid var(--accent)', background: 'var(--accent-soft)', cursor: 'pointer' }}
        >
          <Bell size={16} className="text-accent" />
          <span style={{ fontFamily: 'var(--ui)', fontWeight: 700, fontSize: 14 }}>
            {count} redemption{count === 1 ? '' : 's'} to assign
          </span>
          <span style={{ marginLeft: 'auto' }}>{open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}</span>
        </button>
        {open && list}
        {modal}
      </>
    );
  }

  // banner variant (dashboard). Hidden entirely when the queue is empty.
  if (count === 0) return null;
  return (
    <div className="card" style={{ marginBottom: 20, padding: 16, border: '1px solid var(--accent)', background: 'var(--accent-soft)' }}>
      <button
        onClick={() => setOpen((v) => !v)}
        style={{ width: '100%', display: 'flex', alignItems: 'center', gap: 10, background: 'none', border: 0, cursor: 'pointer', textAlign: 'left' }}
      >
        <Bell size={18} className="text-accent" />
        <span style={{ fontFamily: 'var(--ui)', fontWeight: 700, fontSize: 14 }}>
          {count} redemption{count === 1 ? '' : 's'} to assign
        </span>
        {agingCount > 0 ? (
          <span style={{ marginLeft: 6, fontSize: 12, fontWeight: 600, color: 'var(--warn)' }}>
            · {agingCount} waiting &gt;30m
          </span>
        ) : (
          <span className="sub" style={{ marginLeft: 6 }}>rung on Square — tap to assign a customer</span>
        )}
        <span style={{ marginLeft: 'auto' }}>{open ? <ChevronUp size={18} /> : <ChevronDown size={18} />}</span>
      </button>
      {open && list}
      {modal}
    </div>
  );
}
