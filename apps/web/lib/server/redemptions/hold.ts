import 'server-only';

import { ANY_LOCATION } from '@engine/adapters/square/redemptionWebhook';

/**
 * How long an in-app redeem "hold" waits for its matching Square payment.
 *
 * The app-first redeem does NOT touch the ledger. It records a hold (a
 * pending_redemptions row); the Square webhook deducts exactly once when the
 * matching "Other" tender arrives inside this window. After the window the hold
 * expires and frees the credit again. Ten minutes covers ringing up a sale
 * without leaving stale holds around.
 *
 * The webhook route passes the same value as its match window — keep them equal.
 */
export const REDEEM_HOLD_WINDOW_MS = 10 * 60 * 1000;

/**
 * The Square location a hold is expected at. Set SQUARE_LOCATION_ID to pin it;
 * unset, a hold matches a payment from any location (fine for a single shop).
 */
export function redeemLocationId(): string {
  return process.env.SQUARE_LOCATION_ID?.trim() || ANY_LOCATION;
}
