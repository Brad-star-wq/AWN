import 'server-only';

import { engine } from '@/lib/server/engine';

/**
 * Run a money-moving action at most once per `key`.
 *
 * A double-tap sends the same action twice, milliseconds apart. A plain "has
 * this already happened?" check does not stop that: both requests look before
 * either has written. So we take a Postgres advisory lock on the key first. The
 * second request waits on the lock until the first has finished, then its
 * `findExisting` sees the first one's result and returns it instead of running
 * again.
 *
 * The lock is held on a connection from a dedicated two-connection pool
 * (`engine.lockSql`), never the main pool, so requests waiting on a lock can't
 * starve the one doing the work of a connection. The work itself runs through
 * the engine's normal repositories. No schema change is needed. `findExisting` must be able to recognise a completed run by
 * the key alone (e.g. drafts stamped with it, a ledger entry keyed on it).
 */
export async function runOnce<T>(
  key: string,
  findExisting: () => Promise<T | null>,
  run: () => Promise<T>,
): Promise<T> {
  const result = await engine.lockSql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtextextended(${`awn-once:${key}`}, 0))`;
    const existing = await findExisting();
    if (existing !== null) return existing;
    return run();
  });
  return result as T;
}

/** A client-supplied idempotency key we are willing to trust as a key. */
export function validKey(key: string | undefined): key is string {
  return typeof key === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(key);
}

/**
 * The intake a key already produced, if any: every draft stub taken in by one
 * intake/buy is stamped with its transaction id, on both the store-credit and
 * the cash path, so the drafts are the one record common to both.
 */
export async function findIntakeByKey(
  key: string,
): Promise<{ customerId: string; draftId: string } | null> {
  const [row] = await engine.sql`
    select id, source_customer_id
      from draft_products
     where attributes->>'txnId' = ${key} and source_customer_id is not null
     order by created_at
     limit 1
  `;
  return row ? { customerId: row.source_customer_id as string, draftId: row.id as string } : null;
}
