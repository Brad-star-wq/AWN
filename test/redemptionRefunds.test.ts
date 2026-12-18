import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ledger } from '../src/domain/ledger';
import { InMemoryLedgerRepository } from '../src/adapters/inMemoryLedgerRepository';
import { InMemoryRedemptionRepository } from '../src/adapters/inMemoryRedemptionRepository';
import { InMemoryWebhookEventStore } from '../src/adapters/square/pendingRedemptions';
import { InMemoryAlertStore } from '../src/adapters/square/alerts';
import { processRedemptionEvent } from '../src/adapters/square/redemptionWebhook';
import { finalizeRedemption, reassignRedemption, remainingCents } from '../src/domain/redemptions';

/**
 * Refunds against a redemption (Dec 2026 audit).
 *
 * Two bugs these pin down:
 *  1. The first partial refund used to mark the whole redemption reversed, so a
 *     second partial refund was dropped and the customer lost that credit.
 *  2. A refund that arrived before the payment was assigned was ignored, leaving
 *     the row assignable — a customer could be charged for a refunded sale.
 */

const T = '2026-06-19T15:06:00.000Z';

function setup() {
  const repo = new InMemoryLedgerRepository();
  repo.addCustomer({ id: 'cust_1', displayName: 'Marcus' });
  repo.addCustomer({ id: 'cust_2', displayName: 'Dana' });
  const ledger = new Ledger(repo);
  const alerts = new InMemoryAlertStore();
  const deps = {
    redemptions: new InMemoryRedemptionRepository(),
    events: new InMemoryWebhookEventStore(),
    ledger,
    alerts,
  };
  return { ledger, alerts, deps };
}

const payment = (id: string, eventId: string, amount: number) => ({
  event_id: eventId,
  type: 'payment.updated',
  data: {
    object: {
      payment: {
        id,
        status: 'COMPLETED',
        location_id: 'L_SHOP',
        amount_money: { amount, currency: 'USD' },
        created_at: T,
        updated_at: T,
        source_type: 'EXTERNAL',
      },
    },
  },
});

const refund = (id: string, eventId: string, paymentId: string, amount: number) => ({
  event_id: eventId,
  type: 'refund.updated',
  data: {
    object: {
      refund: {
        id,
        status: 'COMPLETED',
        payment_id: paymentId,
        amount_money: { amount, currency: 'USD' },
        created_at: T,
        updated_at: T,
      },
    },
  },
});

/** Ring a $40 "Other" payment and assign it to cust_1 (balance 100 → 60). */
async function redeemed(deps: ReturnType<typeof setup>['deps'], ledger: Ledger, paymentId = 'sqpay_1') {
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 10000 });
  const res = await processRedemptionEvent(payment(paymentId, `evt_${paymentId}`, 4000), deps);
  const id = (res as { redemptionId: string }).redemptionId;
  await finalizeRedemption(
    { redemptionId: id, customerId: 'cust_1', amountCents: 4000, squarePaymentId: paymentId, origin: 'square_pos_other_tender' },
    { ledger, redemptions: deps.redemptions },
  );
  assert.equal(await ledger.getBalance('cust_1'), 6000);
  return id;
}

test('two partial refunds each return their own amount (the lost-credit regression)', async () => {
  const { ledger, deps } = setup();
  const id = await redeemed(deps, ledger);

  const r1 = await processRedemptionEvent(refund('rf_1', 'evt_r1', 'sqpay_1', 1000), deps);
  assert.equal(r1.kind, 'REFUND_REVERSED');
  assert.equal(await ledger.getBalance('cust_1'), 7000);
  const afterFirst = await deps.redemptions.getById(id);
  assert.equal(afterFirst!.status, 'finalized', 'a partial refund must not close the redemption');
  assert.equal(remainingCents(afterFirst!), 3000);

  const r2 = await processRedemptionEvent(refund('rf_2', 'evt_r2', 'sqpay_1', 1500), deps);
  assert.equal(r2.kind, 'REFUND_REVERSED');
  assert.equal(await ledger.getBalance('cust_1'), 8500, '$100 − $40 + $10 + $15');
  assert.equal((await deps.redemptions.getById(id))!.status, 'finalized');
});

test('refunds that add up to the whole redemption close it as reversed', async () => {
  const { ledger, deps } = setup();
  const id = await redeemed(deps, ledger);
  await processRedemptionEvent(refund('rf_1', 'evt_r1', 'sqpay_1', 1000), deps);
  await processRedemptionEvent(refund('rf_2', 'evt_r2', 'sqpay_1', 3000), deps);
  assert.equal(await ledger.getBalance('cust_1'), 10000);
  assert.equal((await deps.redemptions.getById(id))!.status, 'reversed');
});

test('a single full refund still reverses the redemption (unchanged behaviour)', async () => {
  const { ledger, deps } = setup();
  const id = await redeemed(deps, ledger);
  const res = await processRedemptionEvent(refund('rf_1', 'evt_r1', 'sqpay_1', 4000), deps);
  assert.equal(res.kind, 'REFUND_REVERSED');
  assert.equal(await ledger.getBalance('cust_1'), 10000);
  assert.equal((await deps.redemptions.getById(id))!.status, 'reversed');
});

test('credit returned can never exceed what was redeemed', async () => {
  const { ledger, deps } = setup();
  await redeemed(deps, ledger);
  await processRedemptionEvent(refund('rf_1', 'evt_r1', 'sqpay_1', 3000), deps);
  // A second refund larger than what is left is capped at the remaining $10.
  await processRedemptionEvent(refund('rf_2', 'evt_r2', 'sqpay_1', 9000), deps);
  assert.equal(await ledger.getBalance('cust_1'), 10000);
  // And once fully refunded, a further refund returns nothing.
  const extra = await processRedemptionEvent(refund('rf_3', 'evt_r3', 'sqpay_1', 500), deps);
  assert.equal(extra.kind, 'IGNORED');
  assert.equal(await ledger.getBalance('cust_1'), 10000);
});

test('a retried refund is counted once, even under a new event id', async () => {
  const { ledger, deps } = setup();
  const id = await redeemed(deps, ledger);
  await processRedemptionEvent(refund('rf_1', 'evt_r1', 'sqpay_1', 1000), deps);
  await processRedemptionEvent(refund('rf_1', 'evt_r1', 'sqpay_1', 1000), deps); // same event
  await processRedemptionEvent(refund('rf_1', 'evt_r1_again', 'sqpay_1', 1000), deps); // same refund, new event id
  assert.equal(await ledger.getBalance('cust_1'), 7000);
  assert.equal((await deps.redemptions.getById(id))!.refundedCents, 1000);
});

test('recordRefund is idempotent on the refund key', async () => {
  const { deps } = setup();
  const row = await deps.redemptions.create({ amountCents: 4000, origin: 'square_pos_other_tender', squarePaymentId: 'p' });
  await deps.redemptions.recordRefund(row.id, 'square-refund:a', 1000);
  const again = await deps.redemptions.recordRefund(row.id, 'square-refund:a', 1000);
  assert.equal(again.refundedCents, 1000);
  assert.deepEqual(again.refunds, { 'square-refund:a': 1000 });
});

test('fully refunded before assignment: the row leaves the queue and nobody is charged', async () => {
  const { ledger, alerts, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 10000 });
  const res = await processRedemptionEvent(payment('sqpay_2', 'evt_p2', 4000), deps);
  const id = (res as { redemptionId: string }).redemptionId;

  const out = await processRedemptionEvent(refund('rf_1', 'evt_r1', 'sqpay_2', 4000), deps);
  assert.deepEqual(out, { kind: 'REFUND_BEFORE_ATTRIBUTION', redemptionId: id, removedFromQueue: true });
  assert.equal((await deps.redemptions.listAwaitingAttribution()).length, 0);
  assert.equal((await deps.redemptions.getById(id))!.status, 'void');
  assert.equal(await ledger.getBalance('cust_1'), 10000);
  assert.equal((await alerts.listOpen()).length, 0, 'handled, so no alert is needed');
});

test('partly refunded before assignment: it stays in the queue at the reduced amount', async () => {
  const { ledger, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 10000 });
  const res = await processRedemptionEvent(payment('sqpay_3', 'evt_p3', 4000), deps);
  const id = (res as { redemptionId: string }).redemptionId;

  const out = await processRedemptionEvent(refund('rf_1', 'evt_r1', 'sqpay_3', 1500), deps);
  assert.deepEqual(out, { kind: 'REFUND_BEFORE_ATTRIBUTION', redemptionId: id, removedFromQueue: false });
  const queued = await deps.redemptions.listAwaitingAttribution();
  assert.equal(queued.length, 1);
  assert.equal(remainingCents(queued[0]!), 2500);

  // Assigning it charges only what was not refunded.
  await finalizeRedemption(
    { redemptionId: id, customerId: 'cust_1', amountCents: remainingCents(queued[0]!), squarePaymentId: 'sqpay_3', origin: 'square_pos_other_tender' },
    { ledger, redemptions: deps.redemptions },
  );
  assert.equal(await ledger.getBalance('cust_1'), 7500);

  // A later refund of the rest returns exactly the rest and closes the row.
  await processRedemptionEvent(refund('rf_2', 'evt_r2', 'sqpay_3', 2500), deps);
  assert.equal(await ledger.getBalance('cust_1'), 10000);
  assert.equal((await deps.redemptions.getById(id))!.status, 'reversed');
});

test('reassign after a partial refund moves only the outstanding amount', async () => {
  const { ledger, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_2', amountCents: 10000 });
  const id = await redeemed(deps, ledger); // cust_1: 100 → 60
  await processRedemptionEvent(refund('rf_1', 'evt_r1', 'sqpay_1', 1000), deps); // cust_1: 70

  // Wrong customer: hand back only the $30 still outstanding (not the full $40).
  const reopened = await reassignRedemption(id, { ledger, redemptions: deps.redemptions });
  assert.equal(await ledger.getBalance('cust_1'), 10000);
  assert.equal(remainingCents(reopened), 3000);

  await finalizeRedemption(
    { redemptionId: id, customerId: 'cust_2', amountCents: remainingCents(reopened), squarePaymentId: 'sqpay_1', origin: 'square_pos_other_tender' },
    { ledger, redemptions: deps.redemptions },
  );
  assert.equal(await ledger.getBalance('cust_2'), 7000);
});
