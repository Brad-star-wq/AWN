-- ============================================================
-- Resale back-office engine — core schema (PostgreSQL / Supabase)
--
-- Principles:
--   • Money is stored as integer cents (bigint). Never floats.
--   • The credit ledger is APPEND-ONLY. A customer's balance is the
--     SUM of their ledger entries, never a stored/mutated column.
--     Rows are never updated or deleted; corrections are new rows.
--   • Idempotency is enforced at the database level, so the same
--     external event can never post twice.
-- ============================================================

-- ---- Customers ---------------------------------------------
create table customers (
  id                uuid primary key default gen_random_uuid(),
  display_name      text not null,
  phone             text,
  -- Link to the POS customer record. This is the join key the
  -- engine uses to match an incoming sale to a customer.
  pos_customer_ref  text unique,
  created_at        timestamptz not null default now(),
  archived_at       timestamptz
);
create index customers_phone_idx on customers (phone);

-- ---- Credit ledger (append-only) ---------------------------
-- balance(customer) = SUM(delta_cents) WHERE customer_id = ?
-- delta_cents is signed: ISSUE > 0, REDEEM < 0.
create type ledger_kind   as enum ('ISSUE', 'REDEEM', 'ADJUST', 'REVERSAL');
create type ledger_source as enum ('INTAKE', 'SALE', 'MANUAL');

create table credit_ledger (
  id               uuid primary key default gen_random_uuid(),
  customer_id      uuid not null references customers(id),
  kind             ledger_kind   not null,
  delta_cents      bigint        not null,           -- signed
  source           ledger_source not null,
  source_ref       text,                             -- intake id / sale order id
  -- Idempotency: the same external event can never post twice.
  idempotency_key  text unique,
  note             text,
  created_by       text,
  created_at       timestamptz   not null default now()
);
create index credit_ledger_customer_idx on credit_ledger (customer_id, created_at);

-- Enforce the sign convention so a bug can't write a positive REDEEM.
alter table credit_ledger add constraint ledger_sign_chk check (
  (kind = 'ISSUE'  and delta_cents > 0) or
  (kind = 'REDEEM' and delta_cents < 0) or
  (kind in ('ADJUST', 'REVERSAL'))
);

-- ---- Draft products ----------------------------------------
-- Items taken in at the counter become drafts here, finished
-- later, and pushed to the POS catalog when ready.
create type item_type    as enum ('SHOE', 'CARD', 'OTHER');
create type draft_status as enum ('DRAFT', 'READY', 'PUSHED');

create table draft_products (
  id                  uuid primary key default gen_random_uuid(),
  source_customer_id  uuid references customers(id),  -- who sold it to us
  item_type           item_type    not null default 'OTHER',
  attributes          jsonb        not null default '{}'::jsonb,  -- type-specific fields
  price_cents         bigint,
  status              draft_status not null default 'DRAFT',
  online              boolean      not null default false,
  pos_catalog_ref     text,                            -- set once pushed
  created_at          timestamptz  not null default now(),
  pushed_at           timestamptz
);
create index draft_products_status_idx on draft_products (status);

-- ---- Sale events (the adapter seam, inbound) ---------------
-- Every normalized sale the engine receives is recorded here,
-- keyed by its external id for idempotency and reconciliation.
create type sale_event_status as enum ('RECEIVED', 'APPLIED', 'UNMATCHED', 'IGNORED');

create table sale_events (
  id                  uuid primary key default gen_random_uuid(),
  external_id         text not null unique,            -- POS event id (idempotency)
  order_ref           text,
  pos_customer_ref    text,
  customer_id         uuid references customers(id),   -- resolved, if matched
  store_credit_cents  bigint not null default 0,       -- store-credit tender on this sale
  occurred_at         timestamptz,
  status              sale_event_status not null default 'RECEIVED',
  payload             jsonb,                           -- normalized event, for audit
  received_at         timestamptz not null default now(),
  applied_at          timestamptz
);

-- ---- Square reconciliation (Phase 5, app-owned) ------------
-- The app owns *who* and *how much*; the Square webhook only confirms a sale
-- *happened*. These two tables live outside the POS-agnostic engine on
-- purpose: location and the time-window match are Square-shaped concerns.

-- A redeem intent, written when the owner starts a redeem in the app, BEFORE
-- any ledger entry is finalized. The webhook matcher confirms it against a
-- Square OTHER-tender payment (amount + location + time) and only then posts
-- the negative ledger entry (idempotent on the Square payment id).
create type pending_redemption_status as enum ('PENDING', 'RECONCILED', 'EXPIRED');

create table pending_redemptions (
  id                    uuid primary key default gen_random_uuid(),
  customer_id           uuid not null references customers(id),  -- the app owns "who"
  amount_cents          bigint not null check (amount_cents > 0), -- integer cents
  location_id           text not null,                  -- Square location; part of the match key
  status                pending_redemption_status not null default 'PENDING',
  created_at            timestamptz not null default now(),  -- the time-window anchor
  -- Set on reconcile:
  reconciled_payment_id text,                            -- the Square payment that confirmed it
  reconciled_at         timestamptz,
  ledger_entry_id       uuid references credit_ledger(id)
);
-- The matcher only ever scans open intents.
create index pending_redemptions_open_idx
  on pending_redemptions (location_id, amount_cents, created_at)
  where status = 'PENDING';
-- The refund path looks a redemption up by the Square payment it reconciled to.
create index pending_redemptions_payment_idx
  on pending_redemptions (reconciled_payment_id)
  where reconciled_payment_id is not null;

-- Webhook delivery dedupe. Square retries; each event_id is processed at most
-- once. This is the optimization layer — the real double-post guard is still
-- the ledger's unique idempotency_key on the Square payment id.
create table square_webhook_events (
  event_id      text primary key,                        -- Square event_id
  event_type    text,                                    -- payment.updated, refund.created, ...
  processed_at  timestamptz not null default now()
);

-- The loud, recoverable surface for cases the matcher refuses to auto-resolve
-- (no pending, ambiguous, stale, refund-with-no-redemption). Persisted so they
-- are checkable and a dashboard can list/resolve them.
create type reconciliation_alert_kind as enum
  ('NO_PENDING', 'AMBIGUOUS', 'STALE_PENDING', 'REFUND_NO_REDEMPTION');

create table reconciliation_alerts (
  id            uuid primary key default gen_random_uuid(),
  kind          reconciliation_alert_kind not null,
  payment_id    text,
  refund_id     text,
  amount_cents  bigint,
  location_id   text,
  pending_id    uuid,
  detail        jsonb,
  resolved_at   timestamptz,
  created_at    timestamptz not null default now()
);
create index reconciliation_alerts_open_idx
  on reconciliation_alerts (created_at) where resolved_at is null;

-- ---- Redemptions (v2, attribute-on-arrival) ----------------
-- One record type for a redemption from either origin. See db/redemptions.sql
-- for the full rationale; kept here so a fresh `db:setup` provisions it too.
-- Distinct from pending_redemptions (kept only as a legacy fast path).
create type redemption_origin as enum ('square_pos_other_tender', 'app_external_payment');
create type redemption_status as enum
  ('awaiting_attribution', 'finalized', 'reversed', 'void');

create table redemptions (
  id                  uuid primary key default gen_random_uuid(),
  customer_id         uuid references customers(id),               -- null until attributed
  amount_cents        bigint not null check (amount_cents > 0),    -- integer cents
  location_id         text,
  square_payment_id   text unique,                                 -- one payment → one redemption
  square_order_id     text,                                        -- null for idea 1; set for idea 2
  origin              redemption_origin not null,
  status              redemption_status not null default 'awaiting_attribution',
  ledger_entry_id     uuid references credit_ledger(id),           -- set on finalize
  flags               jsonb,                                       -- e.g. {"negative_balance": true}
  attribution_attempt integer not null default 1,                  -- namespaces the redeem idempotency key across reassigns
  refunds             jsonb not null default '{}'::jsonb,          -- Square refunds applied: refund key → cents
  created_at          timestamptz not null default now(),
  finalized_at        timestamptz,
  updated_at          timestamptz not null default now()
);
create index redemptions_status_idx on redemptions (status);
create index redemptions_awaiting_idx
  on redemptions (created_at) where status = 'awaiting_attribution';
-- Live attribution queue (Phase D): publish row changes to Supabase Realtime.
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'redemptions'
     )
  then
    execute 'alter publication supabase_realtime add table redemptions';
  end if;
end$$;

-- ---- intake_options -------------------------------------------------------
-- Owner-editable pick-lists behind the intake/finish forms (Settings CRUD).
-- App-layer presentation config, not engine data. See db/intake_options.sql for
-- the full note; seeded from apps/web/lib/categories.ts constants on first read.
create table if not exists intake_options (
  id          uuid primary key default gen_random_uuid(),
  kind        text not null check (kind in ('category', 'brand', 'condition', 'size', 'color')),
  category    text not null default '',   -- '' for kind='category'; parent category otherwise
  value       text not null,
  created_at  timestamptz not null default now(),
  unique (kind, category, value)
);
create index if not exists intake_options_kind_category_idx on intake_options (kind, category);
