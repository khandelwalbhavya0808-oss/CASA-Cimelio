-- Casa Cimelio · 0001 · Core schema
-- Money is stored as whole paise (bigint). Time is timestamptz (UTC).
-- Every table has Row Level Security enabled in 0003; policies live there.

create extension if not exists pg_trgm with schema extensions;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Time-ordered UUIDv7 (Postgres < 18 has no native uuidv7()).
create or replace function public.uuid_v7()
returns uuid
language sql
volatile
set search_path = pg_catalog, pg_temp
as $$
  select encode(
    set_bit(
      set_bit(
        overlay(
          uuid_send(gen_random_uuid())
          placing substring(int8send((extract(epoch from clock_timestamp()) * 1000)::bigint) from 3)
          from 1 for 6
        ),
        52, 1
      ),
      53, 1
    ),
    'hex'
  )::uuid;
$$;

-- Short, unambiguous public reference: PREFIX-XXXXXX (Crockford base32, 6 chars ≈ 1.07e9).
create or replace function public.gen_reference(prefix text)
returns text
language plpgsql
volatile
set search_path = pg_catalog, pg_temp
as $$
declare
  alphabet constant text := '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  raw bytea := uuid_send(gen_random_uuid());
  out text := '';
  i int;
begin
  for i in 0..5 loop
    out := out || substr(alphabet, (get_byte(raw, i) % 32) + 1, 1);
  end loop;
  return prefix || '-' || out;
end;
$$;

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin allow-list (managed in SQL only, never from the UI)
-- ---------------------------------------------------------------------------

create table public.admin_emails (
  email      text primary key
             check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  created_at timestamptz not null default now()
);

insert into public.admin_emails (email) values ('casacimelio@gmail.com');

-- ---------------------------------------------------------------------------
-- Catalogue
-- ---------------------------------------------------------------------------

create table public.fabrics (
  id                 text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(id) <= 80),
  slug               text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  bolt_number        text not null check (length(bolt_number) between 1 and 8),
  name               text not null check (length(name) between 1 and 120),
  composition        text not null check (length(composition) <= 300),
  surcharge_paise    bigint check (surcharge_paise is null or surcharge_paise between 0 and 10000000000),
  surcharge_label    text not null default 'To confirm' check (length(surcharge_label) <= 60),
  weight             text not null check (length(weight) <= 120),
  weave              text not null check (length(weave) <= 120),
  handle             text not null check (length(handle) <= 300),
  season             text not null check (length(season) <= 120),
  care               text not null check (length(care) <= 300),
  offered_in         text not null check (length(offered_in) <= 200),
  offered_categories text[] not null default '{}'
                     check (offered_categories <@ array['overcoats','turtlenecks','polos','sweaters','shirts','trousers','t-shirts','relaxed-trousers','tailored-trousers']::text[]),
  best_for           jsonb not null default '[]'::jsonb check (jsonb_typeof(best_for) = 'array'),
  swatch_image       jsonb not null check (jsonb_typeof(swatch_image) = 'object'),
  image              text check (image is null or length(image) <= 1000),
  weave_pattern      text check (weave_pattern is null or weave_pattern in ('poplin','wool-silk','interlock')),
  swatches           jsonb not null default '[]'::jsonb check (jsonb_typeof(swatches) = 'array'),
  notes              text not null default '' check (length(notes) <= 2000),
  sort_order         integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);

create index fabrics_sort_idx on public.fabrics (sort_order, id);

create table public.products (
  id                         text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(id) <= 80),
  slug                       text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 80),
  name                       text not null check (length(name) between 1 and 120),
  short_name                 text not null check (length(short_name) between 1 and 80),
  category                   text not null
                             check (category in ('overcoats','turtlenecks','polos','sweaters','shirts','trousers','t-shirts','relaxed-trousers','tailored-trousers')),
  category_label             text not null check (length(category_label) between 1 and 60),
  backdrop_label             text not null check (length(backdrop_label) between 1 and 40),
  colourway                  text not null check (length(colourway) between 1 and 80),
  edition_line               text not null check (length(edition_line) between 1 and 120),
  garment_color_hex          text not null check (garment_color_hex ~ '^#[0-9A-Fa-f]{6}$'),
  -- null = "not specified" (the stage palette treats undefined and false differently)
  prefer_light_stage         boolean,
  background_color_override  text check (background_color_override is null or background_color_override ~ '^#[0-9A-Fa-f]{6}$'),
  -- null renders as "Price to confirm" and blocks checkout
  price_paise                bigint check (price_paise is null or price_paise between 0 and 10000000000),
  sort_order                 integer not null,
  status                     text not null default 'draft' check (status in ('draft','published','archived')),
  available                  boolean not null default true,
  source_photo               text check (source_photo is null or length(source_photo) <= 300),
  image                      text check (image is null or length(image) <= 1000),
  responsive_image           jsonb check (responsive_image is null or jsonb_typeof(responsive_image) = 'object'),
  alt_text                   text not null check (length(alt_text) between 1 and 300),
  alt_image                  text check (alt_image is null or length(alt_image) <= 1000),
  artwork_variant            text check (artwork_variant is null or artwork_variant in ('monogram-tee','terrace-pant','meridian-trouser')),
  fabric_id                  text not null references public.fabrics (id) on delete restrict,
  fabric_name                text not null check (length(fabric_name) between 1 and 160),
  description                text not null check (length(description) <= 2000),
  construction_details       text[] not null default '{}',
  colourways                 jsonb not null
                             check (jsonb_typeof(colourways) = 'array' and jsonb_array_length(colourways) between 1 and 12),
  lead_time                  text not null check (length(lead_time) <= 120),
  custom_cutout_url          text check (custom_cutout_url is null or custom_cutout_url ~ '^https://'),
  search_text                text generated always as (
                               lower(name || ' ' || short_name || ' ' || category_label || ' ' || colourway || ' ' || fabric_name || ' ' || edition_line)
                             ) stored,
  created_at                 timestamptz not null default now(),
  updated_at                 timestamptz not null default now()
);

create index products_fabric_id_idx on public.products (fabric_id);
create index products_status_sort_idx on public.products (status, sort_order, id);
create index products_search_trgm_idx on public.products using gin (search_text extensions.gin_trgm_ops);

-- ---------------------------------------------------------------------------
-- Customers
-- ---------------------------------------------------------------------------

create table public.profiles (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  email      text not null check (length(email) <= 254),
  full_name  text not null default '' check (length(full_name) <= 120),
  phone      text not null default '' check (length(phone) <= 32),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index profiles_email_idx on public.profiles (lower(email));
create index profiles_created_idx on public.profiles (created_at desc, user_id desc);

create table public.wishlist_items (
  user_id    uuid not null references auth.users (id) on delete cascade,
  product_id text not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);

create index wishlist_items_product_idx on public.wishlist_items (product_id);

-- Monogram spec: {initials: 1-3 capitals, placement, style, thread}. Full enum
-- validation happens in the Worker (shared with the UI); the DB enforces shape.
create or replace function public.is_valid_monogram(m jsonb)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select m is null or (
    jsonb_typeof(m) = 'object'
    and coalesce(m ->> 'initials', '') ~ '^[A-Z]{1,3}$'
    and coalesce(m ->> 'placement', '') ~ '^[a-z-]{1,40}$'
    and coalesce(m ->> 'style', '') ~ '^[a-z-]{1,40}$'
    and coalesce(m ->> 'thread', '') ~ '^[a-z-]{1,40}$'
  );
$$;

create table public.bag_items (
  id         uuid primary key default public.uuid_v7(),
  user_id    uuid not null references auth.users (id) on delete cascade,
  line_key   text not null check (length(line_key) between 1 and 600),
  product_id text not null references public.products (id) on delete cascade,
  fabric_id  text references public.fabrics (id) on delete cascade,
  colour     text not null check (length(colour) between 1 and 80),
  size       text not null check (size in ('S','M','L','XL','Made-to-Measure')),
  notes      text not null default '' check (length(notes) <= 1000),
  monogram   jsonb check (public.is_valid_monogram(monogram)),
  quantity   integer not null check (quantity between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, line_key)
);

create index bag_items_product_idx on public.bag_items (product_id);
create index bag_items_fabric_idx on public.bag_items (fabric_id) where fabric_id is not null;

-- ---------------------------------------------------------------------------
-- Policy settings (single row, typed)
-- ---------------------------------------------------------------------------

create table public.policy_settings (
  id                              boolean primary key default true check (id),
  pending_payment_minutes         integer not null default 30 check (pending_payment_minutes between 5 and 1440),
  production_start_hours          integer not null default 24 check (production_start_hours between 1 and 720),
  damage_report_hours             integer not null default 48 check (damage_report_hours between 1 and 720),
  refund_processing_days          integer not null default 7 check (refund_processing_days between 1 and 60),
  alteration_window_days          integer not null default 14 check (alteration_window_days between 0 and 365),
  alteration_return_business_days integer not null default 5 check (alteration_return_business_days between 1 and 60),
  delivery_days_min               integer not null default 10 check (delivery_days_min between 1 and 120),
  delivery_days_max               integer not null default 18 check (delivery_days_max between 1 and 180),
  monogram_price_paise            bigint not null default 0 check (monogram_price_paise between 0 and 100000000),
  grievance_officer_name          text not null default '' check (length(grievance_officer_name) <= 120),
  grievance_officer_email         text not null default '' check (length(grievance_officer_email) <= 254),
  grievance_officer_phone         text not null default '' check (length(grievance_officer_phone) <= 32),
  inbox_email                     text not null default 'casacimelio@gmail.com'
                                  check (inbox_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  updated_at                      timestamptz not null default now(),
  check (delivery_days_max >= delivery_days_min)
);

insert into public.policy_settings (id) values (true);

-- ---------------------------------------------------------------------------
-- Orders
-- ---------------------------------------------------------------------------
-- Stage machine (enforced in public.order_transition_allowed):
--   pending_payment → placed → awaiting_confirmation → cutting → production
--   → quality_check → dispatched → delivered
--   cancelled is reachable only before cutting begins.

create table public.orders (
  id                        uuid primary key default public.uuid_v7(),
  reference                 text not null unique check (reference ~ '^CC-[0-9A-HJKMNP-TV-Z]{6}$'),
  user_id                   uuid not null references auth.users (id) on delete restrict,
  idempotency_key           uuid not null,
  request_hash              text not null check (length(request_hash) = 64),
  email                     text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  full_name                 text not null check (length(full_name) between 1 and 120),
  phone                     text not null check (length(phone) between 6 and 32),
  shipping_address          text not null check (length(shipping_address) between 10 and 1000),
  stage                     text not null default 'pending_payment'
                            check (stage in ('pending_payment','placed','awaiting_confirmation','cutting','production','quality_check','dispatched','delivered','cancelled')),
  payment_status            text not null default 'pending'
                            check (payment_status in ('pending','paid','refunded','partially_refunded')),
  currency                  text not null default 'INR' check (currency = 'INR'),
  subtotal_paise            bigint not null check (subtotal_paise >= 0),
  total_paise               bigint not null check (total_paise > 0),
  refunded_paise            bigint not null default 0,
  policy_snapshot           jsonb not null check (jsonb_typeof(policy_snapshot) = 'object'),
  admin_note                text not null default '' check (length(admin_note) <= 4000),
  tracking_carrier          text check (tracking_carrier is null or length(tracking_carrier) <= 80),
  tracking_number           text check (tracking_number is null or length(tracking_number) <= 80),
  tracking_url              text check (tracking_url is null or tracking_url ~ '^https://'),
  cancel_reason             text check (cancel_reason is null or length(cancel_reason) <= 500),
  payment_expires_at        timestamptz not null,
  placed_at                 timestamptz,
  confirmation_requested_at timestamptz,
  confirmed_at              timestamptz,
  cutting_at                timestamptz,
  production_at             timestamptz,
  quality_check_at          timestamptz,
  dispatched_at             timestamptz,
  delivered_at              timestamptz,
  cancelled_at              timestamptz,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  unique (user_id, idempotency_key),
  check (refunded_paise between 0 and total_paise),
  check (subtotal_paise = total_paise),
  -- money state and order stage are coupled in the schema, not only in plpgsql
  check (stage in ('pending_payment', 'cancelled') or payment_status <> 'pending'),
  check (stage in ('pending_payment', 'cancelled') or placed_at is not null),
  check (payment_status <> 'pending' or refunded_paise = 0),
  check (payment_status <> 'paid' or refunded_paise = 0),
  check (payment_status <> 'refunded' or refunded_paise = total_paise),
  check (payment_status <> 'partially_refunded' or (refunded_paise > 0 and refunded_paise < total_paise)),
  check (stage <> 'delivered' or delivered_at is not null),
  check (stage <> 'cancelled' or cancelled_at is not null),
  check (stage <> 'dispatched' or tracking_number is not null)
);

create index orders_user_created_idx on public.orders (user_id, created_at desc);
-- ids are UUIDv7 (time-ordered), so keyset pagination runs on id alone.
create index orders_stage_id_idx on public.orders (stage, id desc);
create index orders_placed_idx on public.orders (placed_at) where placed_at is not null;
create index orders_pending_expiry_idx on public.orders (payment_expires_at) where stage = 'pending_payment';
create index orders_created_at_idx on public.orders (created_at);
create index orders_search_trgm_idx on public.orders
  using gin ((lower(reference || ' ' || email || ' ' || full_name)) extensions.gin_trgm_ops);

create table public.order_items (
  id                   uuid primary key default public.uuid_v7(),
  order_id             uuid not null references public.orders (id) on delete cascade,
  position             smallint not null check (position between 1 and 50),
  bag_line_key         text check (bag_line_key is null or length(bag_line_key) <= 600),
  product_id           text not null references public.products (id) on delete restrict,
  fabric_id            text references public.fabrics (id) on delete set null,
  product_name         text not null check (length(product_name) between 1 and 120),
  product_category     text not null
                       check (product_category in ('overcoats','turtlenecks','polos','sweaters','shirts','trousers','t-shirts','relaxed-trousers','tailored-trousers')),
  fabric_name          text not null check (length(fabric_name) between 1 and 160),
  colour               text not null check (length(colour) between 1 and 80),
  size                 text not null check (size in ('S','M','L','XL','Made-to-Measure')),
  notes                text not null default '' check (length(notes) <= 1000),
  monogram             jsonb check (public.is_valid_monogram(monogram)),
  quantity             integer not null check (quantity between 1 and 20),
  unit_base_paise      bigint not null check (unit_base_paise >= 0),
  unit_surcharge_paise bigint not null check (unit_surcharge_paise >= 0),
  unit_monogram_paise  bigint not null check (unit_monogram_paise >= 0),
  unit_price_paise     bigint not null,
  line_total_paise     bigint not null,
  unique (order_id, position),
  check (unit_price_paise = unit_base_paise + unit_surcharge_paise + unit_monogram_paise),
  check (line_total_paise = unit_price_paise * quantity)
);

create index order_items_product_idx on public.order_items (product_id);
create index order_items_fabric_idx on public.order_items (fabric_id) where fabric_id is not null;

create table public.order_events (
  id            bigint generated always as identity primary key,
  order_id      uuid not null references public.orders (id) on delete cascade,
  from_stage    text check (from_stage is null or from_stage in ('pending_payment','placed','awaiting_confirmation','cutting','production','quality_check','dispatched','delivered','cancelled')),
  to_stage      text not null check (to_stage in ('pending_payment','placed','awaiting_confirmation','cutting','production','quality_check','dispatched','delivered','cancelled')),
  actor         text not null check (actor in ('customer','admin','system')),
  actor_user_id uuid references auth.users (id) on delete set null,
  note          text not null default '' check (length(note) <= 2000),
  created_at    timestamptz not null default now()
);

create index order_events_order_idx on public.order_events (order_id, id);
create index order_events_actor_idx on public.order_events (actor_user_id) where actor_user_id is not null;

-- ---------------------------------------------------------------------------
-- Payments & refunds
-- ---------------------------------------------------------------------------

create table public.payments (
  id                  uuid primary key default public.uuid_v7(),
  order_id            uuid not null references public.orders (id) on delete restrict,
  provider            text not null check (provider in ('mock','razorpay')),
  provider_order_id   text not null unique check (length(provider_order_id) <= 120),
  provider_payment_id text unique check (provider_payment_id is null or length(provider_payment_id) <= 120),
  amount_paise        bigint not null check (amount_paise > 0),
  status              text not null default 'created' check (status in ('created','paid','failed')),
  paid_at             timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  check (status <> 'paid' or (paid_at is not null and provider_payment_id is not null))
);

create index payments_order_idx on public.payments (order_id);
-- At most one live payment per order: checkout retries reuse it, so an order can never be paid twice.
create unique index payments_one_live_per_order on public.payments (order_id) where status in ('created', 'paid');

-- Webhook inbox: one row per provider event, so redelivery is a no-op.
create table public.payment_webhook_events (
  provider     text not null check (provider in ('mock','razorpay')),
  event_id     text not null check (length(event_id) <= 200),
  event_type   text not null check (length(event_type) <= 100),
  payload      jsonb not null,
  received_at  timestamptz not null default now(),
  processed_at timestamptz,
  -- What the event did. unknown_payment / amount_mismatch are kept (not rolled back) so an
  -- anomaly always leaves a durable row for the admin, never just a log line.
  outcome      text check (outcome is null or outcome in ('processed','duplicate','unknown_payment','amount_mismatch')),
  primary key (provider, event_id)
);

create table public.refunds (
  id                 uuid primary key default public.uuid_v7(),
  order_id           uuid not null references public.orders (id) on delete restrict,
  payment_id         uuid not null references public.payments (id) on delete restrict,
  amount_paise       bigint not null check (amount_paise > 0),
  reason             text not null check (length(reason) between 1 and 500),
  status             text not null default 'pending' check (status in ('pending','succeeded','failed')),
  provider_refund_id text unique check (provider_refund_id is null or length(provider_refund_id) <= 120),
  attempts           integer not null default 0,
  next_attempt_at    timestamptz not null default now(),
  last_error         text check (last_error is null or length(last_error) <= 2000),
  idempotency_key    uuid unique,
  created_by         uuid references auth.users (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  processed_at       timestamptz,
  check ((status = 'succeeded') = (processed_at is not null))
);

create index refunds_order_idx on public.refunds (order_id);
create index refunds_payment_idx on public.refunds (payment_id);
create index refunds_created_by_idx on public.refunds (created_by) where created_by is not null;
create index refunds_due_idx on public.refunds (next_attempt_at) where status = 'pending';

-- ---------------------------------------------------------------------------
-- Damage reports
-- ---------------------------------------------------------------------------

create table public.damage_reports (
  id              uuid primary key default public.uuid_v7(),
  order_id        uuid not null references public.orders (id) on delete restrict,
  user_id         uuid not null references auth.users (id) on delete cascade,
  description     text not null check (length(description) between 10 and 4000),
  evidence_url    text not null check (evidence_url ~ '^https://' and length(evidence_url) <= 1000),
  status          text not null default 'open' check (status in ('open','approved','rejected')),
  resolution_note text not null default '' check (length(resolution_note) <= 2000),
  resolved_by     uuid references auth.users (id) on delete set null,
  resolved_at     timestamptz,
  created_at      timestamptz not null default now(),
  check ((status = 'open') = (resolved_at is null))
);

create index damage_reports_order_idx on public.damage_reports (order_id);
create index damage_reports_user_idx on public.damage_reports (user_id);
create index damage_reports_resolved_by_idx on public.damage_reports (resolved_by) where resolved_by is not null;
create unique index damage_reports_one_open_per_order on public.damage_reports (order_id) where status = 'open';

-- ---------------------------------------------------------------------------
-- Consultations & waitlist
-- ---------------------------------------------------------------------------

create table public.consultations (
  id             uuid primary key default public.uuid_v7(),
  reference      text not null unique check (reference ~ '^AT-[0-9A-HJKMNP-TV-Z]{6}$'),
  mode           text not null check (mode in ('atelier','virtual')),
  name           text not null check (length(name) between 1 and 120),
  email          text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  preferred_date date not null,
  interest       text not null check (length(interest) between 1 and 120),
  notes          text not null default '' check (length(notes) <= 2000),
  status         text not null default 'new' check (status in ('new','contacted','scheduled','closed')),
  admin_note     text not null default '' check (length(admin_note) <= 4000),
  user_id        uuid references auth.users (id) on delete set null,
  idempotency_key uuid not null unique,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create index consultations_status_idx on public.consultations (status, id desc);
create index consultations_user_idx on public.consultations (user_id) where user_id is not null;

create table public.waitlist_requests (
  id          uuid primary key default public.uuid_v7(),
  product_id  text not null references public.products (id) on delete cascade,
  email       text not null check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(email) <= 254),
  notified_at timestamptz,
  created_at  timestamptz not null default now(),
  unique (product_id, email)
);

create index waitlist_pending_idx on public.waitlist_requests (product_id) where notified_at is null;

-- ---------------------------------------------------------------------------
-- Audit log (append-only; written by triggers in 0002)
-- ---------------------------------------------------------------------------

create table public.audit_log (
  id            bigint generated always as identity primary key,
  actor_user_id uuid,
  actor_email   text,
  action        text not null check (action in ('insert','update','delete')),
  table_name    text not null,
  row_id        text not null,
  before        jsonb,
  after         jsonb,
  created_at    timestamptz not null default now()
);

create index audit_log_created_idx on public.audit_log (created_at desc, id desc);
create index audit_log_row_idx on public.audit_log (table_name, row_id, id desc);

-- ---------------------------------------------------------------------------
-- Email outbox (Postgres queue, SKIP LOCKED) and rate limits
-- ---------------------------------------------------------------------------

create table public.email_outbox (
  id                  uuid primary key default public.uuid_v7(),
  template            text not null check (template ~ '^[a-z_]{1,60}$'),
  to_email            text not null check (to_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and length(to_email) <= 254),
  payload             jsonb not null check (jsonb_typeof(payload) = 'object'),
  dedupe_key          text not null unique check (length(dedupe_key) <= 300),
  status              text not null default 'pending' check (status in ('pending','sending','sent','dead')),
  attempts            integer not null default 0 check (attempts >= 0),
  next_attempt_at     timestamptz not null default now(),
  last_error          text check (last_error is null or length(last_error) <= 2000),
  provider_message_id text,
  created_at          timestamptz not null default now(),
  sent_at             timestamptz
) with (fillfactor = 70, autovacuum_vacuum_scale_factor = 0.01, autovacuum_vacuum_cost_delay = 0);

create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status in ('pending','sending');
create index email_outbox_dead_idx on public.email_outbox (created_at desc) where status = 'dead';
create index email_outbox_sent_idx on public.email_outbox (sent_at) where status = 'sent';

create table public.rate_limits (
  bucket       text not null check (length(bucket) <= 200),
  window_start timestamptz not null,
  hits         integer not null default 0,
  primary key (bucket, window_start)
) with (fillfactor = 70, autovacuum_vacuum_scale_factor = 0.02);

create index rate_limits_window_idx on public.rate_limits (window_start);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------

create trigger fabrics_updated_at before update on public.fabrics for each row execute function public.set_updated_at();
create trigger products_updated_at before update on public.products for each row execute function public.set_updated_at();
create trigger profiles_updated_at before update on public.profiles for each row execute function public.set_updated_at();
create trigger bag_items_updated_at before update on public.bag_items for each row execute function public.set_updated_at();
create trigger policy_settings_updated_at before update on public.policy_settings for each row execute function public.set_updated_at();
create trigger orders_updated_at before update on public.orders for each row execute function public.set_updated_at();
create trigger payments_updated_at before update on public.payments for each row execute function public.set_updated_at();
create trigger refunds_updated_at before update on public.refunds for each row execute function public.set_updated_at();
create trigger consultations_updated_at before update on public.consultations for each row execute function public.set_updated_at();
