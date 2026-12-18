import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Ledger } from '../src/domain/ledger';
import { InMemoryLedgerRepository } from '../src/adapters/inMemoryLedgerRepository';
import { InMemoryRedemptionRepository } from '../src/adapters/inMemoryRedemptionRepository';
import {
  InMemoryPendingRedemptionStore,
  InMemoryWebhookEventStore,
} from '../src/adapters/square/pendingRedemptions';
import { InMemoryAlertStore } from '../src/adapters/square/alerts';
import { ANY_LOCATION, processRedemptionEvent } from '../src/adapters/square/redemptionWebhook';
import {
  availableCreditCents,
  createPendingRedemption,
  expireStalePendings,
} from '../src/adapters/square/createPendingRedemption';
import { finalizeRedemption } from '../src/domain/redemptions';

/**
 * The app-first redeem as a HOLD (Dec 2026 audit, "double deduction").
 *
 * Before: the app deducted on Redeem, then the Square "Other" tender it told the
 * owner to ring landed in the assign queue and deducted again. Now the app only
 * places a hold; the Square payment is the single thing that deducts.
 */

const WINDOW = 10 * 60 * 1000;
const T0 = '2026-06-19T15:00:00.000Z';
const at = (minutes: number) => new Date(Date.parse(T0) + minutes * 60_000).toISOString();

function setup() {
  const repo = new InMemoryLedgerRepository();
  repo.addCustomer({ id: 'cust_1', displayName: 'Marcus' });
  repo.addCustomer({ id: 'cust_2', displayName: 'Dana' });
  const ledger = new Ledger(repo);
  const pendings = new InMemoryPendingRedemptionStore();
  const alerts = new InMemoryAlertStore();
  const deps = {
    redemptions: new InMemoryRedemptionRepository(),
    events: new InMemoryWebhookEventStore(),
    ledger,
    pendings,
    alerts,
    fastPathWindowMs: WINDOW,
  };
  return { ledger, pendings, alerts, deps };
}

function payment(id: string, eventId: string, amount: number, when: string, location = 'L_SHOP') {
  return {
    event_id: eventId,
    type: 'payment.updated',
    data: {
      object: {
        payment: {
          id,
          status: 'COMPLETED',
          location_id: location,
          amount_money: { amount, currency: 'USD' },
          created_at: when,
          updated_at: when,
          source_type: 'EXTERNAL',
        },
      },
    },
  };
}

function refund(id: string, eventId: string, paymentId: string, amount: number, when: string) {
  return {
    event_id: eventId,
    type: 'refund.updated',
    data: {
      object: {
        refund: {
          id,
          status: 'COMPLETED',
          payment_id: paymentId,
          amount_money: { amount, currency: 'USD' },
          created_at: when,
          updated_at: when,
        },
      },
    },
  };
}

test('hold then Square payment deducts exactly once (the double-deduction regression)', async () => {
  const { ledger, pendings, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 10000 });

  // App: Redeem $40 → a hold, NOT a ledger entry.
  await createPendingRedemption(
    { customerId: 'cust_1', amountCents: 4000, locationId: ANY_LOCATION, createdAt: at(0) },
    { balances: ledger, pendings },
  );
  assert.equal(await ledger.getBalance('cust_1'), 10000, 'a hold must not deduct');
  assert.equal(await availableCreditCents('cust_1', { balances: ledger, pendings }), 6000);

  // Square: the owner rings the $40 "Other" tender three minutes later.
  const res = await processRedemptionEvent(payment('sqpay_1', 'evt_1', 4000, at(3)), deps);
  assert.equal(res.kind, 'AUTO_ATTRIBUTED');
  assert.equal(await ledger.getBalance('cust_1'), 6000, 'deducted once, by the Square payment');

  // Nothing is left in the assign queue to deduct a second time.
  assert.equal((await deps.redemptions.listAwaitingAttribution()).length, 0);
  // The hold is consumed, so it no longer reserves credit either.
  assert.equal(await availableCreditCents('cust_1', { balances: ledger, pendings }), 6000);

  // A webhook replay changes nothing.
  await processRedemptionEvent(payment('sqpay_1', 'evt_1', 4000, at(3)), deps);
  await processRedemptionEvent(payment('sqpay_1', 'evt_1b', 4000, at(3)), deps);
  assert.equal(await ledger.getBalance('cust_1'), 6000);
});

test('an any-location hold matches a payment from whatever location Square reports', async () => {
  const { ledger, pendings, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 5000 });
  await createPendingRedemption(
    { customerId: 'cust_1', amountCents: 2500, locationId: ANY_LOCATION, createdAt: at(0) },
    { balances: ledger, pendings },
  );
  const res = await processRedemptionEvent(payment('sqpay_2', 'evt_2', 2500, at(1), 'L_ANYTHING'), deps);
  assert.equal(res.kind, 'AUTO_ATTRIBUTED');
  assert.equal(await ledger.getBalance('cust_1'), 2500);
});

test('two holds for the same amount are ambiguous: the payment goes to a human, nothing is guessed', async () => {
  const { ledger, pendings, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 5000 });
  await ledger.issueCredit({ customerId: 'cust_2', amountCents: 5000 });
  for (const customerId of ['cust_1', 'cust_2']) {
    await createPendingRedemption(
      { customerId, amountCents: 2000, locationId: ANY_LOCATION, createdAt: at(0) },
      { balances: ledger, pendings },
    );
  }
  const res = await processRedemptionEvent(payment('sqpay_3', 'evt_3', 2000, at(1)), deps);
  assert.equal(res.kind, 'AWAITING_ATTRIBUTION');
  assert.equal(await ledger.getBalance('cust_1'), 5000);
  assert.equal(await ledger.getBalance('cust_2'), 5000);
});

test('a payment outside the hold window is not auto-matched', async () => {
  const { ledger, pendings, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 5000 });
  await createPendingRedemption(
    { customerId: 'cust_1', amountCents: 2000, locationId: ANY_LOCATION, createdAt: at(0) },
    { balances: ledger, pendings },
  );
  const res = await processRedemptionEvent(payment('sqpay_4', 'evt_4', 2000, at(11)), deps);
  assert.equal(res.kind, 'AWAITING_ATTRIBUTION');
  assert.equal(await ledger.getBalance('cust_1'), 5000);
});

test('a hold that never sees its payment expires and frees the credit', async () => {
  const { ledger, pendings } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 5000 });
  const deps = { balances: ledger, pendings };
  await createPendingRedemption(
    { customerId: 'cust_1', amountCents: 5000, locationId: ANY_LOCATION, createdAt: at(0) },
    deps,
  );
  assert.equal(await availableCreditCents('cust_1', deps), 0);

  assert.equal(await expireStalePendings(pendings, at(5), WINDOW), 0, 'still inside the window');
  assert.equal(await availableCreditCents('cust_1', deps), 0);

  assert.equal(await expireStalePendings(pendings, at(11), WINDOW), 1);
  assert.equal(await availableCreditCents('cust_1', deps), 5000);
  assert.equal(await ledger.getBalance('cust_1'), 5000, 'nothing was ever deducted');
});

test('a second hold cannot reuse credit the first hold already reserved', async () => {
  const { ledger, pendings } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 6000 });
  const deps = { balances: ledger, pendings };
  await createPendingRedemption(
    { customerId: 'cust_1', amountCents: 6000, locationId: ANY_LOCATION, createdAt: at(0) },
    deps,
  );
  await assert.rejects(
    createPendingRedemption(
      { customerId: 'cust_1', amountCents: 100, locationId: ANY_LOCATION, createdAt: at(1) },
      deps,
    ),
    /exceeds available credit/,
  );
});

test('dismiss: an unassigned "Other" payment that was not store credit leaves the queue and never touches the ledger', async () => {
  const { ledger, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 5000 });
  const res = await processRedemptionEvent(payment('sqpay_venmo', 'evt_5', 3000, at(0)), deps);
  assert.equal(res.kind, 'AWAITING_ATTRIBUTION');
  const id = (res as { redemptionId: string }).redemptionId;

  const voided = await deps.redemptions.markVoid(id);
  assert.equal(voided.status, 'void');
  assert.equal((await deps.redemptions.listAwaitingAttribution()).length, 0);
  assert.equal(await ledger.getBalance('cust_1'), 5000);

  // Idempotent, and a replay of the same payment does not resurrect it.
  assert.equal((await deps.redemptions.markVoid(id)).status, 'void');
  const replay = await processRedemptionEvent(payment('sqpay_venmo', 'evt_5b', 3000, at(0)), deps);
  assert.equal(replay.kind, 'ALREADY_RECORDED');
  assert.equal((await deps.redemptions.listAwaitingAttribution()).length, 0);
});

test('dismiss: a redemption already assigned to a customer cannot be dismissed', async () => {
  const { ledger, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 5000 });
  const res = await processRedemptionEvent(payment('sqpay_6', 'evt_6', 3000, at(0)), deps);
  const id = (res as { redemptionId: string }).redemptionId;
  await finalizeRedemption(
    { redemptionId: id, customerId: 'cust_1', amountCents: 3000, squarePaymentId: 'sqpay_6', origin: 'square_pos_other_tender' },
    { ledger, redemptions: deps.redemptions },
  );
  await assert.rejects(deps.redemptions.markVoid(id), /not awaiting attribution/);
  assert.equal(await ledger.getBalance('cust_1'), 2000);
});

test('a refund of a dismissed payment is ignored quietly: no credit, no alert', async () => {
  const { ledger, alerts, deps } = setup();
  await ledger.issueCredit({ customerId: 'cust_1', amountCents: 5000 });
  const res = await processRedemptionEvent(payment('sqpay_7', 'evt_7', 3000, at(0)), deps);
  await deps.redemptions.markVoid((res as { redemptionId: string }).redemptionId);

  const out = await processRedemptionEvent(refund('rf_7', 'evt_8', 'sqpay_7', 3000, at(2)), deps);
  assert.equal(out.kind, 'IGNORED');
  assert.equal(await ledger.getBalance('cust_1'), 5000);
  assert.equal((await alerts.listOpen()).length, 0);
});
