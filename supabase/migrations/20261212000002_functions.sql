-- Casa Cimelio · 0002 · Functions, triggers, workflows
-- Conventions:
--   * Functions prefixed with "_" are internal: never granted to anon/authenticated.
--   * security definer functions pin search_path.
--   * Errors are raised with a stable machine code as the message (e.g. 'invalid_transition');
--     the Worker maps codes to HTTP statuses and generic visitor copy.

-- ---------------------------------------------------------------------------
-- Identity helpers
-- ---------------------------------------------------------------------------

-- True only for a signed-in user whose *confirmed* account email is on the allow-list.
-- Reads auth.users on every call, so removing an admin takes effect immediately.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from auth.users u
    join public.admin_emails a on a.email = lower(u.email)
    where u.id = auth.uid()
      and u.email_confirmed_at is not null
      and coalesce(u.is_anonymous, false) = false
  );
$$;

create or replace function public._require_admin()
returns void
language plpgsql
stable
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- New auth user -> profile row.
create or replace function public._handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (user_id, email)
  values (new.id, coalesce(new.email, ''))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public._handle_new_user();

-- ---------------------------------------------------------------------------
-- Audit log trigger (append-only)
-- ---------------------------------------------------------------------------

create or replace function public._audit_row()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_row jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
  v_before jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_after jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and v_before - 'updated_at' = v_after - 'updated_at' then
    return new; -- no-op update
  end if;
  insert into public.audit_log (actor_user_id, actor_email, action, table_name, row_id, before, after)
  values (
    auth.uid(),
    nullif(auth.jwt() ->> 'email', ''),
    lower(tg_op),
    tg_table_name,
    coalesce(v_row ->> 'id', v_row ->> 'email', v_row ->> 'user_id', '?'),
    v_before - 'search_text',
    v_after - 'search_text'
  );
  return coalesce(new, old);
end;
$$;

create trigger audit_products after insert or update or delete on public.products for each row execute function public._audit_row();
create trigger audit_fabrics after insert or update or delete on public.fabrics for each row execute function public._audit_row();
create trigger audit_policy_settings after update on public.policy_settings for each row execute function public._audit_row();
create trigger audit_admin_emails after insert or update or delete on public.admin_emails for each row execute function public._audit_row();
create trigger audit_orders after insert or update on public.orders for each row execute function public._audit_row();
create trigger audit_payments after insert or update on public.payments for each row execute function public._audit_row();

-- Mock payments can never touch a real database: a mock payment row is refused unless the
-- database itself opts in (development/test databases only):
--   alter database postgres set app.allow_mock_payments = 'on';
-- This holds even if a Worker is misconfigured with PAYMENT_PROVIDER=mock.
create or replace function public._guard_mock_payment()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  if new.provider = 'mock' and coalesce(current_setting('app.allow_mock_payments', true), '') <> 'on' then
    raise exception 'mock_payments_disabled';
  end if;
  return new;
end;
$$;

create trigger payments_mock_guard before insert or update on public.payments
  for each row execute function public._guard_mock_payment();

create or replace function public._reject_change()
returns trigger
language plpgsql
set search_path = pg_catalog, pg_temp
as $$
begin
  raise exception 'immutable_row' using detail = tg_table_name;
end;
$$;

-- The audit log and order line snapshots are append-only, even for the service role.
create trigger audit_log_append_only before update or delete on public.audit_log
  for each row execute function public._reject_change();
create trigger order_items_immutable before update on public.order_items
  for each row execute function public._reject_change();

-- Orders: the stage machine and the money/identity columns are enforced on every UPDATE,
-- whoever issues it (a Worker bug or a manual SQL fix cannot bypass them).
create or replace function public._guard_order_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.stage is distinct from old.stage and not public.order_transition_allowed(old.stage, new.stage) then
    raise exception 'invalid_transition';
  end if;
  if new.total_paise <> old.total_paise or new.subtotal_paise <> old.subtotal_paise
     or new.user_id <> old.user_id or new.reference <> old.reference
     or new.idempotency_key <> old.idempotency_key or new.request_hash <> old.request_hash
     or new.email <> old.email or new.created_at <> old.created_at
     or new.policy_snapshot <> old.policy_snapshot then
    raise exception 'immutable_column';
  end if;
  if new.refunded_paise < old.refunded_paise then
    raise exception 'immutable_column';
  end if;
  return new;
end;
$$;

create trigger orders_guard before update on public.orders
  for each row execute function public._guard_order_update();
create trigger audit_refunds after insert or update on public.refunds for each row execute function public._audit_row();
create trigger audit_damage_reports after update on public.damage_reports for each row execute function public._audit_row();
create trigger audit_consultations after update on public.consultations for each row execute function public._audit_row();

-- ---------------------------------------------------------------------------
-- Email outbox
-- ---------------------------------------------------------------------------

create or replace function public._enqueue_email(p_template text, p_to text, p_payload jsonb, p_dedupe_key text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  insert into public.email_outbox (template, to_email, payload, dedupe_key)
  values (p_template, lower(p_to), p_payload, p_dedupe_key)
  on conflict (dedupe_key) do nothing;
$$;

create or replace function public._inbox_email()
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select inbox_email from public.policy_settings where id;
$$;

-- Claim due emails. The claim is committed immediately (PostgREST = one tx per call);
-- a crashed sender's rows become due again when the 5-minute lease expires.
create or replace function public.claim_email_batch(p_limit integer)
returns setof public.email_outbox
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  -- A row whose lease expired after the last allowed attempt is poison: retire it.
  update public.email_outbox
  set status = 'dead', last_error = coalesce(last_error, 'lease expired after final attempt')
  where status = 'sending' and next_attempt_at <= now() and attempts >= 6;

  return query
  with due as (
    select id
    from public.email_outbox
    where status in ('pending', 'sending')
      and next_attempt_at <= now()
    order by next_attempt_at
    for update skip locked
    limit least(greatest(p_limit, 1), 50)
  )
  update public.email_outbox e
  set status = 'sending',
      attempts = e.attempts + 1,
      next_attempt_at = now() + interval '5 minutes'
  from due
  where e.id = due.id
  returning e.*;
end;
$$;

-- p_attempt is the lease token returned by the claim: a stale sender cannot touch a re-claimed row.
create or replace function public.complete_email(p_id uuid, p_attempt integer, p_provider_message_id text)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.email_outbox
  set status = 'sent', sent_at = now(), last_error = null, provider_message_id = p_provider_message_id
  where id = p_id and status = 'sending' and attempts = p_attempt;
$$;

-- Backoff after attempt n: 1m, 5m, 30m, 2h, 6h, then dead. ±20% jitter.
create or replace function public.fail_email(p_id uuid, p_attempt integer, p_error text, p_permanent boolean)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.email_outbox
  set status = case when p_permanent or attempts >= 6 then 'dead' else 'pending' end,
      last_error = left(coalesce(p_error, 'unknown'), 2000),
      next_attempt_at = now() + (
        case attempts when 1 then interval '1 minute' when 2 then interval '5 minutes'
                      when 3 then interval '30 minutes' when 4 then interval '2 hours'
                      else interval '6 hours' end
      ) * (0.8 + random() * 0.4)
  where id = p_id and status = 'sending' and attempts = p_attempt;
$$;

create or replace function public.admin_retry_email(p_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  update public.email_outbox
  set status = 'pending', attempts = 0, next_attempt_at = now(), last_error = null
  where id = p_id and status = 'dead';
end;
$$;

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed window)
-- ---------------------------------------------------------------------------

create or replace function public.hit_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_window_seconds integer := greatest(coalesce(p_window_seconds, 60), 1);
  v_window timestamptz := to_timestamp(floor(extract(epoch from now()) / v_window_seconds) * v_window_seconds);
  v_hits integer;
begin
  insert into public.rate_limits (bucket, window_start, hits)
  values (p_bucket, v_window, 1)
  on conflict (bucket, window_start) do update set hits = public.rate_limits.hits + 1
  returning hits into v_hits;
  return v_hits <= p_max;
end;
$$;

-- ---------------------------------------------------------------------------
-- Order stage machine
-- ---------------------------------------------------------------------------

create or replace function public.order_transition_allowed(p_from text, p_to text)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select (p_from, p_to) in (
    ('pending_payment', 'placed'),
    ('pending_payment', 'cancelled'),
    ('placed', 'awaiting_confirmation'),
    ('placed', 'cancelled'),
    ('awaiting_confirmation', 'cutting'),
    ('awaiting_confirmation', 'cancelled'),
    ('cutting', 'production'),
    ('production', 'quality_check'),
    ('quality_check', 'dispatched'),
    ('dispatched', 'delivered')
  );
$$;

create or replace function public._order_email_payload(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'reference', o.reference,
    'full_name', o.full_name,
    'stage', o.stage,
    'total_paise', o.total_paise,
    'refunded_paise', o.refunded_paise,
    'shipping_address', o.shipping_address,
    'tracking_carrier', o.tracking_carrier,
    'tracking_number', o.tracking_number,
    'tracking_url', o.tracking_url,
    'cancel_reason', o.cancel_reason,
    'policy', o.policy_snapshot,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'name', i.product_name, 'category', i.product_category, 'fabric', i.fabric_name,
        'colour', i.colour, 'size', i.size, 'quantity', i.quantity, 'notes', i.notes,
        'monogram', i.monogram, 'line_total_paise', i.line_total_paise
      ) order by i.position)
      from public.order_items i where i.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.orders o
  where o.id = p_order_id;
$$;

-- Refundable balance = paid total − refunded − refunds still in flight.
create or replace function public._refundable_paise(p_order_id uuid)
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select o.total_paise - o.refunded_paise - coalesce((
    select sum(r.amount_paise) from public.refunds r
    where r.order_id = o.id and r.status = 'pending'
  ), 0)
  from public.orders o
  where o.id = p_order_id and o.payment_status in ('paid', 'partially_refunded');
$$;

-- Caller must hold the order row lock.
create or replace function public._create_refund(
  p_order_id uuid, p_amount_paise bigint, p_reason text, p_created_by uuid, p_idempotency_key uuid
)
returns public.refunds
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_refund public.refunds;
  v_payment_id uuid;
  v_available bigint;
begin
  if p_idempotency_key is not null then
    select * into v_refund from public.refunds where idempotency_key = p_idempotency_key;
    if found then
      if v_refund.order_id <> p_order_id or v_refund.amount_paise <> p_amount_paise then
        raise exception 'idempotency_conflict';
      end if;
      return v_refund;
    end if;
  end if;

  select id into v_payment_id
  from public.payments
  where order_id = p_order_id and status = 'paid'
  order by paid_at desc
  limit 1;
  if v_payment_id is null then
    raise exception 'no_paid_payment';
  end if;

  v_available := coalesce(public._refundable_paise(p_order_id), 0);
  if p_amount_paise is null or p_amount_paise <= 0 or p_amount_paise > v_available then
    raise exception 'refund_exceeds_paid';
  end if;

  insert into public.refunds (order_id, payment_id, amount_paise, reason, created_by, idempotency_key)
  values (p_order_id, v_payment_id, p_amount_paise, p_reason, p_created_by, p_idempotency_key)
  returning * into v_refund;

  insert into public.order_events (order_id, from_stage, to_stage, actor, actor_user_id, note)
  select o.id, o.stage, o.stage, case when p_created_by is null then 'system' else 'admin' end, p_created_by,
         -- Customer-visible history: amount only. The admin's reason stays in refunds.reason.
         'Refund initiated: ' || p_amount_paise || ' paise'
  from public.orders o where o.id = p_order_id;

  return v_refund;
end;
$$;

-- The single place stages change. Locks the order, validates the transition,
-- stamps the stage time, writes the history event and queues the email — one transaction.
create or replace function public._apply_order_stage(
  p_order_id uuid, p_to text, p_actor text, p_actor_id uuid, p_note text
)
returns public.orders
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
  v_from text;
  v_refundable bigint;
  v_payload jsonb;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'order_not_found';
  end if;
  v_from := o.stage;
  if not public.order_transition_allowed(v_from, p_to) then
    raise exception 'invalid_transition';
  end if;

  update public.orders set
    stage = p_to,
    placed_at = case when p_to = 'placed' then now() else placed_at end,
    confirmation_requested_at = case when p_to = 'awaiting_confirmation' then now() else confirmation_requested_at end,
    confirmed_at = case when p_to = 'cutting' then now() else confirmed_at end,
    cutting_at = case when p_to = 'cutting' then now() else cutting_at end,
    production_at = case when p_to = 'production' then now() else production_at end,
    quality_check_at = case when p_to = 'quality_check' then now() else quality_check_at end,
    dispatched_at = case when p_to = 'dispatched' then now() else dispatched_at end,
    delivered_at = case when p_to = 'delivered' then now() else delivered_at end,
    cancelled_at = case when p_to = 'cancelled' then now() else cancelled_at end,
    cancel_reason = case when p_to = 'cancelled' then coalesce(nullif(left(p_note, 500), ''), cancel_reason) else cancel_reason end
  where id = p_order_id
  returning * into o;

  insert into public.order_events (order_id, from_stage, to_stage, actor, actor_user_id, note)
  values (o.id, v_from, p_to, p_actor, p_actor_id, coalesce(left(p_note, 2000), ''));

  if p_to = 'cancelled' and o.payment_status in ('paid', 'partially_refunded') then
    v_refundable := coalesce(public._refundable_paise(o.id), 0);
    if v_refundable > 0 then
      perform public._create_refund(o.id, v_refundable, 'Commission cancelled before cutting', null, null);
    end if;
  end if;

  v_payload := public._order_email_payload(o.id);

  if p_to = 'placed' then
    perform public._enqueue_email('order_placed', o.email, v_payload, 'order:' || o.id || ':placed');
    perform public._enqueue_email('admin_new_order', public._inbox_email(), v_payload, 'order:' || o.id || ':admin_placed');
  elsif p_to = 'cancelled' then
    -- An unpaid order that lapsed is not news to the customer.
    if v_from <> 'pending_payment' then
      perform public._enqueue_email('order_cancelled', o.email, v_payload, 'order:' || o.id || ':cancelled');
    end if;
  else
    perform public._enqueue_email('order_stage', o.email, v_payload, 'order:' || o.id || ':stage:' || p_to);
  end if;

  if p_actor = 'customer' then
    perform public._enqueue_email(
      'admin_order_update', public._inbox_email(),
      v_payload || jsonb_build_object('event', p_to),
      'order:' || o.id || ':admin_customer:' || p_to
    );
  end if;

  return o;
end;
$$;

-- ---------------------------------------------------------------------------
-- Checkout: idempotent order creation (called by the Worker with the service role only)
-- ---------------------------------------------------------------------------
-- p_lines: [{position, bag_line_key, product_id, fabric_id, colour, size, notes, monogram,
--            quantity, unit_base_paise, unit_surcharge_paise, unit_monogram_paise}]
-- The Worker prices every line (shared/pricing.ts); this function re-checks each
-- price against the live catalogue inside the transaction and refuses on any drift.

create or replace function public.create_order(
  p_user_id uuid,
  p_email text,
  p_idempotency_key uuid,
  p_request_hash text,
  p_full_name text,
  p_phone text,
  p_shipping_address text,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
  s public.policy_settings;
  v_bad_unpriced integer;
  v_bad_price integer;
  v_bad_product integer;
  v_line_count integer;
  v_subtotal bigint;
  v_constraint text;
  v_attempt integer := 0;
  v_payment jsonb;
begin
  -- Replay: same key returns the original order; a different payload under the same key is refused.
  select * into o from public.orders where user_id = p_user_id and idempotency_key = p_idempotency_key;
  if found then
    if o.request_hash <> p_request_hash then
      raise exception 'idempotency_conflict';
    end if;
    select to_jsonb(p) into v_payment from public.payments p
      where p.order_id = o.id and p.status = 'created' order by p.created_at desc limit 1;
    return jsonb_build_object('order_id', o.id, 'reference', o.reference, 'total_paise', o.total_paise,
      'stage', o.stage, 'payment_status', o.payment_status, 'replayed', true, 'payment', v_payment);
  end if;

  if jsonb_typeof(p_lines) <> 'array' then
    raise exception 'invalid_lines';
  end if;
  v_line_count := jsonb_array_length(p_lines);
  if v_line_count < 1 or v_line_count > 30 then
    raise exception 'invalid_lines';
  end if;

  select * into s from public.policy_settings where id;

  with l as (
    select * from jsonb_to_recordset(p_lines) as x(
      position int, product_id text, fabric_id text, colour text, monogram jsonb, quantity int,
      unit_base_paise bigint, unit_surcharge_paise bigint, unit_monogram_paise bigint)
  )
  select
    count(*) filter (where p.id is null or p.status <> 'published' or not p.available
                       or (l.fabric_id is not null and (f.id is null or not (p.category = any (f.offered_categories))))
                       or not (
                         exists (select 1 from jsonb_array_elements(p.colourways) cw where cw ->> 'name' = l.colour)
                         or (f.id is not null and exists (select 1 from jsonb_array_elements(f.swatches) sw where sw ->> 'name' = l.colour))
                       )),
    count(*) filter (where p.price_paise is null or (l.fabric_id is not null and f.surcharge_paise is null)),
    count(*) filter (where l.unit_base_paise is distinct from p.price_paise
                       or l.unit_surcharge_paise is distinct from (case when l.fabric_id is null then 0 else f.surcharge_paise end)
                       or l.unit_monogram_paise is distinct from (case when l.monogram is null then 0 else s.monogram_price_paise end))
  into v_bad_product, v_bad_unpriced, v_bad_price
  from l
  left join public.products p on p.id = l.product_id
  left join public.fabrics f on f.id = l.fabric_id;

  if v_bad_product > 0 then raise exception 'product_unavailable'; end if;
  if v_bad_unpriced > 0 then raise exception 'unpriced_item'; end if;
  if v_bad_price > 0 then raise exception 'price_changed'; end if;

  select sum((x.unit_base_paise + x.unit_surcharge_paise + x.unit_monogram_paise) * x.quantity)
  into v_subtotal
  from jsonb_to_recordset(p_lines) as x(unit_base_paise bigint, unit_surcharge_paise bigint,
                                         unit_monogram_paise bigint, quantity int);

  if v_subtotal is null or v_subtotal <= 0 then
    raise exception 'unpriced_item';
  end if;

  loop
    v_attempt := v_attempt + 1;
    begin
      insert into public.orders (
        reference, user_id, idempotency_key, request_hash, email, full_name, phone, shipping_address,
        subtotal_paise, total_paise, policy_snapshot, payment_expires_at
      ) values (
        public.gen_reference('CC'), p_user_id, p_idempotency_key, p_request_hash, lower(p_email),
        p_full_name, p_phone, p_shipping_address, v_subtotal, v_subtotal,
        to_jsonb(s) - 'id' - 'updated_at' - 'inbox_email',
        now() + make_interval(mins => s.pending_payment_minutes)
      )
      returning * into o;
      exit;
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'orders_user_id_idempotency_key_key' then
        -- A concurrent request with the same key won the race: answer as a replay.
        return public.create_order(p_user_id, p_email, p_idempotency_key, p_request_hash,
                                   p_full_name, p_phone, p_shipping_address, p_lines);
      elsif v_attempt >= 5 then
        raise;
      end if;
    end;
  end loop;

  insert into public.order_items (
    order_id, position, bag_line_key, product_id, fabric_id, product_name, product_category, fabric_name,
    colour, size, notes, monogram, quantity, unit_base_paise, unit_surcharge_paise, unit_monogram_paise,
    unit_price_paise, line_total_paise
  )
  select o.id, x.position, x.bag_line_key, x.product_id, x.fabric_id, p.name, p.category,
         coalesce(f.name, p.fabric_name), x.colour, x.size, coalesce(x.notes, ''), x.monogram, x.quantity,
         x.unit_base_paise, x.unit_surcharge_paise, x.unit_monogram_paise,
         x.unit_base_paise + x.unit_surcharge_paise + x.unit_monogram_paise,
         (x.unit_base_paise + x.unit_surcharge_paise + x.unit_monogram_paise) * x.quantity
  from jsonb_to_recordset(p_lines) as x(
    position int, bag_line_key text, product_id text, fabric_id text, colour text, size text,
    notes text, monogram jsonb, quantity int, unit_base_paise bigint, unit_surcharge_paise bigint,
    unit_monogram_paise bigint)
  join public.products p on p.id = x.product_id
  left join public.fabrics f on f.id = x.fabric_id;

  insert into public.order_events (order_id, from_stage, to_stage, actor, actor_user_id, note)
  values (o.id, null, 'pending_payment', 'customer', p_user_id, 'Commission submitted');

  insert into public.profiles (user_id, email, full_name, phone)
  values (p_user_id, lower(p_email), p_full_name, p_phone)
  on conflict (user_id) do update set full_name = excluded.full_name, phone = excluded.phone;

  return jsonb_build_object('order_id', o.id, 'reference', o.reference, 'total_paise', o.total_paise,
    'stage', o.stage, 'payment_status', o.payment_status, 'replayed', false, 'payment', null);
end;
$$;

create or replace function public.attach_payment(
  p_order_id uuid, p_provider text, p_provider_order_id text, p_amount_paise bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
  pay public.payments;
begin
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if o.stage <> 'pending_payment' or o.payment_expires_at <= now() then raise exception 'invalid_transition'; end if;
  if o.total_paise <> p_amount_paise then raise exception 'amount_mismatch'; end if;

  -- One live payment per order: a concurrent or retried checkout gets the existing one back.
  select * into pay from public.payments where order_id = p_order_id and status in ('created', 'paid');
  if found then
    return to_jsonb(pay);
  end if;

  insert into public.payments (order_id, provider, provider_order_id, amount_paise)
  values (p_order_id, p_provider, p_provider_order_id, p_amount_paise)
  returning * into pay;
  return to_jsonb(pay);
end;
$$;

-- Payment captured (webhook or verified client callback). Idempotent by (provider, event_id)
-- and by payment status. Late payments on lapsed orders are kept and refunded automatically.
create or replace function public.record_payment_captured(
  p_provider text,
  p_event_id text,
  p_event_type text,
  p_payload jsonb,
  p_provider_order_id text,
  p_provider_payment_id text,
  p_amount_paise bigint
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inserted integer;
  pay public.payments;
  o public.orders;
begin
  insert into public.payment_webhook_events (provider, event_id, event_type, payload)
  values (p_provider, p_event_id, p_event_type, coalesce(p_payload, '{}'::jsonb))
  on conflict do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return jsonb_build_object('status', 'duplicate');
  end if;

  select * into pay from public.payments
  where provider = p_provider and provider_order_id = p_provider_order_id
  for update;
  if not found then
    -- Not one of ours: the browser only learns a provider order id after attach_payment has
    -- committed, so a capture cannot race it. Keep the event (durable, visible to the admin)
    -- and acknowledge, so the provider does not retry for a day and then disable the webhook.
    update public.payment_webhook_events set processed_at = now(), outcome = 'unknown_payment'
      where provider = p_provider and event_id = p_event_id;
    return jsonb_build_object('status', 'unknown_payment');
  end if;

  if pay.status = 'paid' then
    update public.payment_webhook_events set processed_at = now(), outcome = 'duplicate'
      where provider = p_provider and event_id = p_event_id;
    return jsonb_build_object('status', 'duplicate');
  end if;

  if pay.amount_paise <> p_amount_paise then
    -- Money moved that does not match the order. Never mark it paid; record it, put it on the
    -- order's history and email the atelier inbox so a person refunds it in the provider dashboard.
    update public.payment_webhook_events set processed_at = now(), outcome = 'amount_mismatch'
      where provider = p_provider and event_id = p_event_id;
    select * into o from public.orders where id = pay.order_id;
    insert into public.order_events (order_id, from_stage, to_stage, actor, note)
    values (o.id, o.stage, o.stage, 'system',
            'Payment amount mismatch: captured ' || p_amount_paise || ' paise, expected ' || pay.amount_paise
            || ' paise (provider payment ' || coalesce(p_provider_payment_id, '?') || '). Not accepted; refund it from the provider dashboard.');
    perform public._enqueue_email(
      'admin_payment_alert', public._inbox_email(),
      public._order_email_payload(o.id) || jsonb_build_object(
        'captured_paise', p_amount_paise, 'expected_paise', pay.amount_paise,
        'provider_payment_id', coalesce(p_provider_payment_id, '')),
      'payment_alert:' || p_provider || ':' || p_event_id
    );
    return jsonb_build_object('status', 'amount_mismatch', 'reference', o.reference);
  end if;

  update public.payments
  set status = 'paid', provider_payment_id = p_provider_payment_id, paid_at = now()
  where id = pay.id;

  select * into o from public.orders where id = pay.order_id for update;

  update public.orders set payment_status = 'paid' where id = o.id;

  if o.stage = 'pending_payment' then
    perform public._apply_order_stage(o.id, 'placed', 'system', null, 'Payment received in full');
    delete from public.bag_items b
    using public.order_items i
    where i.order_id = o.id and b.user_id = o.user_id and b.line_key = i.bag_line_key;
  else
    -- Paid after the order lapsed (or was cancelled): never keep money for an order we will not make.
    insert into public.order_events (order_id, from_stage, to_stage, actor, note)
    values (o.id, o.stage, o.stage, 'system', 'Payment arrived after the order closed; refunding in full');
    perform public._create_refund(o.id, o.total_paise, 'Payment received after the order closed', null, null);
  end if;

  update public.payment_webhook_events set processed_at = now(), outcome = 'processed'
    where provider = p_provider and event_id = p_event_id;

  return jsonb_build_object('status', 'processed', 'reference', o.reference);
end;
$$;

-- ---------------------------------------------------------------------------
-- Refund processing (Worker, service role)
-- ---------------------------------------------------------------------------

create or replace function public.claim_refund_batch(p_limit integer)
returns table (
  refund_id uuid, order_id uuid, amount_paise bigint, provider text,
  provider_payment_id text, attempts integer
)
language sql
security definer
set search_path = public, pg_temp
as $$
  with due as (
    select r.id
    from public.refunds r
    where r.status = 'pending' and r.next_attempt_at <= now()
    order by r.next_attempt_at
    for update skip locked
    limit least(greatest(p_limit, 1), 20)
  ), claimed as (
    update public.refunds r
    set attempts = r.attempts + 1, next_attempt_at = now() + interval '10 minutes'
    from due
    where r.id = due.id
    returning r.*
  )
  select c.id, c.order_id, c.amount_paise, p.provider, p.provider_payment_id, c.attempts
  from claimed c
  join public.payments p on p.id = c.payment_id;
$$;

create or replace function public.record_refund_result(
  p_refund_id uuid, p_success boolean, p_provider_refund_id text, p_error text, p_permanent boolean
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.refunds;
  o public.orders;
begin
  select * into r from public.refunds where id = p_refund_id for update;
  if not found or r.status <> 'pending' then
    return;
  end if;

  if p_success then
    select * into o from public.orders where id = r.order_id for update;
    if o.refunded_paise + r.amount_paise > o.total_paise then
      -- Should be impossible (balance is checked on create and retry). Never abort after the
      -- provider has paid out: park it for a human and keep the provider id.
      update public.refunds
      set status = 'failed', provider_refund_id = p_provider_refund_id,
          last_error = 'needs_review: provider refunded but amount exceeds the order balance'
      where id = r.id;
      return;
    end if;

    update public.refunds
    set status = 'succeeded', provider_refund_id = p_provider_refund_id, processed_at = now(), last_error = null
    where id = r.id;

    update public.orders
    set refunded_paise = refunded_paise + r.amount_paise,
        payment_status = case when refunded_paise + r.amount_paise >= total_paise then 'refunded' else 'partially_refunded' end
    where id = r.order_id
    returning * into o;

    insert into public.order_events (order_id, from_stage, to_stage, actor, note)
    values (o.id, o.stage, o.stage, 'system', 'Refund completed: ' || r.amount_paise || ' paise');

    perform public._enqueue_email(
      'refund_issued', o.email,
      public._order_email_payload(o.id) || jsonb_build_object('refund_paise', r.amount_paise),
      'refund:' || r.id
    );
  else
    update public.refunds
    set status = case when p_permanent or r.attempts >= 8 then 'failed' else 'pending' end,
        last_error = left(coalesce(p_error, 'unknown'), 2000),
        next_attempt_at = now() + least(interval '6 hours', interval '2 minutes' * power(2, r.attempts))
    where id = r.id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Scheduled housekeeping (Worker cron, service role)
-- ---------------------------------------------------------------------------

-- Grace: an order with an open payment gets 15 extra minutes, so a capture whose webhook is
-- delayed is accepted rather than cancelled and auto-refunded. One bad order never blocks the rest.
create or replace function public.expire_pending_orders()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_count integer := 0;
  v_failed integer := 0;
begin
  for v_id in
    select o.id from public.orders o
    where o.stage = 'pending_payment'
      and o.payment_expires_at < now()
      and not (
        o.payment_expires_at > now() - interval '15 minutes'
        and exists (select 1 from public.payments p where p.order_id = o.id and p.status = 'created')
      )
    order by o.payment_expires_at
    for update of o skip locked
    limit 200
  loop
    begin
      perform public._apply_order_stage(v_id, 'cancelled', 'system', null, 'Payment was not completed in time');
      v_count := v_count + 1;
    exception when others then
      v_failed := v_failed + 1;
      raise warning 'expire_pending_orders: order % not expired: % (%)', v_id, sqlerrm, sqlstate;
    end;
  end loop;
  return jsonb_build_object('expired', v_count, 'failed', v_failed);
end;
$$;

create or replace function public.prune_housekeeping()
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  delete from public.rate_limits where window_start < now() - interval '1 day';
  delete from public.email_outbox where status = 'sent' and sent_at < now() - interval '30 days';
  delete from public.email_outbox where status = 'dead' and created_at < now() - interval '90 days';
  delete from public.payment_webhook_events where processed_at < now() - interval '180 days';
$$;

-- ---------------------------------------------------------------------------
-- Customer actions (callable by the signed-in owner)
-- ---------------------------------------------------------------------------

create or replace function public._my_order_id(p_reference text)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  select id into v_id from public.orders where reference = upper(p_reference) and user_id = auth.uid();
  if v_id is null then
    raise exception 'order_not_found';
  end if;
  return v_id;
end;
$$;

create or replace function public.customer_confirm_order(p_reference text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
begin
  o := public._apply_order_stage(public._my_order_id(p_reference), 'cutting', 'customer', auth.uid(),
                                 'Patron confirmed the commission summary');
  return o.stage;
end;
$$;

-- Free cancellation until cutting begins: the stage machine forbids cancelled after cutting.
create or replace function public.customer_cancel_order(p_reference text, p_reason text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
begin
  o := public._apply_order_stage(public._my_order_id(p_reference), 'cancelled', 'customer', auth.uid(),
                                 coalesce(nullif(left(trim(p_reason), 500), ''), 'Cancelled by patron'));
  return o.stage;
end;
$$;

create or replace function public.customer_report_damage(p_reference text, p_description text, p_evidence_url text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
  v_hours integer;
  v_report_id uuid;
begin
  select * into o from public.orders where id = public._my_order_id(p_reference) for update;
  if o.stage <> 'delivered' then
    raise exception 'not_delivered';
  end if;
  v_hours := coalesce((o.policy_snapshot ->> 'damage_report_hours')::int, 48);
  if now() > o.delivered_at + make_interval(hours => v_hours) then
    raise exception 'damage_window_closed';
  end if;

  -- Each report emails the patron and the atelier; cap them so a rejected report cannot be
  -- resubmitted endlessly from the browser.
  if (select count(*) from public.damage_reports d where d.order_id = o.id) >= 3 then
    raise exception 'damage_report_limit';
  end if;

  begin
    insert into public.damage_reports (order_id, user_id, description, evidence_url)
    values (o.id, auth.uid(), trim(p_description), trim(p_evidence_url))
    returning id into v_report_id;
  exception when unique_violation then
    raise exception 'damage_report_open';
  end;

  insert into public.order_events (order_id, from_stage, to_stage, actor, actor_user_id, note)
  values (o.id, o.stage, o.stage, 'customer', auth.uid(), 'Damage report submitted');

  perform public._enqueue_email('damage_report_received', o.email,
    public._order_email_payload(o.id), 'damage:' || v_report_id || ':ack');
  perform public._enqueue_email('admin_damage_report', public._inbox_email(),
    public._order_email_payload(o.id) || jsonb_build_object('description', trim(p_description), 'evidence_url', trim(p_evidence_url)),
    'damage:' || v_report_id || ':admin');

  return v_report_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Consultations & waitlist (Worker, service role, after validation + rate limit)
-- ---------------------------------------------------------------------------

create or replace function public.submit_consultation(
  p_idempotency_key uuid, p_mode text, p_name text, p_email text, p_preferred_date date,
  p_interest text, p_notes text, p_user_id uuid
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c public.consultations;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_attempt integer := 0;
begin
  select * into c from public.consultations where idempotency_key = p_idempotency_key;
  if found then
    return c.reference;
  end if;
  if p_preferred_date < v_today or p_preferred_date > v_today + 365 then
    raise exception 'invalid_date';
  end if;

  loop
    v_attempt := v_attempt + 1;
    begin
      insert into public.consultations (reference, mode, name, email, preferred_date, interest, notes, user_id, idempotency_key)
      values (public.gen_reference('AT'), p_mode, trim(p_name), lower(trim(p_email)), p_preferred_date,
              p_interest, coalesce(trim(p_notes), ''), p_user_id, p_idempotency_key)
      returning * into c;
      exit;
    exception when unique_violation then
      if v_attempt >= 5 then raise; end if;
      select * into c from public.consultations where idempotency_key = p_idempotency_key;
      if found then return c.reference; end if;
    end;
  end loop;

  perform public._enqueue_email('consultation_received', c.email, to_jsonb(c) - 'admin_note' - 'idempotency_key',
                                'consultation:' || c.id || ':ack');
  perform public._enqueue_email('admin_consultation', public._inbox_email(), to_jsonb(c) - 'admin_note' - 'idempotency_key',
                                'consultation:' || c.id || ':admin');
  return c.reference;
end;
$$;

create or replace function public.submit_waitlist(p_product_id text, p_email text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not exists (select 1 from public.products where id = p_product_id and status = 'archived') then
    raise exception 'product_unavailable';
  end if;
  insert into public.waitlist_requests (product_id, email)
  values (p_product_id, lower(trim(p_email)))
  on conflict (product_id, email) do update set notified_at = null
    where public.waitlist_requests.notified_at is not null;
end;
$$;

-- Archived piece republished -> notify its waitlist once.
create or replace function public._notify_waitlist_on_publish()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.status = 'published' and old.status <> 'published' then
    insert into public.email_outbox (template, to_email, payload, dedupe_key)
    select 'waitlist_reissued', w.email,
           jsonb_build_object('product_name', new.name, 'product_slug', new.slug),
           'waitlist:' || w.id || ':' || to_char(now(), 'YYYYMMDD')
    from public.waitlist_requests w
    where w.product_id = new.id and w.notified_at is null
    on conflict (dedupe_key) do nothing;

    update public.waitlist_requests set notified_at = now()
    where product_id = new.id and notified_at is null;
  end if;
  return new;
end;
$$;

create trigger products_waitlist_notify
  after update of status on public.products
  for each row execute function public._notify_waitlist_on_publish();

-- ---------------------------------------------------------------------------
-- Public catalogue & search (anon)
-- ---------------------------------------------------------------------------

create or replace function public.get_public_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'products', coalesce((
      select jsonb_agg(to_jsonb(p) - 'search_text' - 'created_at' - 'updated_at' order by p.sort_order, p.id)
      from public.products p
      where p.status in ('published', 'archived')
    ), '[]'::jsonb),
    'fabrics', coalesce((
      select jsonb_agg(to_jsonb(f) - 'created_at' - 'updated_at' order by f.sort_order, f.id)
      from public.fabrics f
    ), '[]'::jsonb),
    'settings', (
      select to_jsonb(s) - 'id' - 'updated_at' - 'inbox_email'
      from public.policy_settings s where s.id
    )
  );
$$;

-- Typo-tolerant: substring match OR trigram word similarity ≥ 0.3 (e.g. "turtelneck", "cashmir").
create or replace function public.search_catalog(p_query text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  q text := lower(left(trim(coalesce(p_query, '')), 80));
begin
  if length(q) < 2 then
    return jsonb_build_object('products', '[]'::jsonb, 'fabrics', '[]'::jsonb);
  end if;
  perform set_config('pg_trgm.word_similarity_threshold', '0.3', true);

  return jsonb_build_object(
    'products', coalesce((
      select jsonb_agg(id order by score desc, sort_order)
      from (
        select p.id, p.sort_order,
               greatest(case when strpos(p.search_text, q) > 0 then 1.0 else 0 end,
                        word_similarity(q, p.search_text)) as score
        from public.products p
        where p.status = 'published'
          and (strpos(p.search_text, q) > 0 or q <% p.search_text)
        order by score desc, p.sort_order
        limit 12
      ) ranked
    ), '[]'::jsonb),
    'fabrics', coalesce((
      select jsonb_agg(id order by score desc, sort_order)
      from (
        select f.id, f.sort_order,
               greatest(case when strpos(t.doc, q) > 0 then 1.0 else 0 end, word_similarity(q, t.doc)) as score
        from public.fabrics f
        cross join lateral (select lower(f.name || ' ' || f.composition || ' ' || f.weave || ' ' || f.handle) as doc) t
        where strpos(t.doc, q) > 0 or q <% t.doc
        order by score desc, f.sort_order
        limit 8
      ) ranked
    ), '[]'::jsonb)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin workflows (each checks is_admin() itself; RLS is the second wall)
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_order_stage(
  p_order_id uuid, p_to text, p_note text,
  p_tracking_carrier text default null, p_tracking_number text default null, p_tracking_url text default null
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders;
begin
  perform public._require_admin();
  select * into o from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;

  if p_to = 'cutting' and o.stage = 'awaiting_confirmation' and coalesce(trim(p_note), '') = '' then
    -- Cutting without the patron's click needs a recorded reason (e.g. confirmed by phone).
    raise exception 'note_required';
  end if;
  if p_to in ('pending_payment', 'placed') then
    raise exception 'invalid_transition'; -- only payments move orders into "placed"
  end if;

  if p_to = 'dispatched' then
    update public.orders set
      tracking_carrier = coalesce(nullif(trim(p_tracking_carrier), ''), tracking_carrier),
      tracking_number = coalesce(nullif(trim(p_tracking_number), ''), tracking_number),
      tracking_url = coalesce(nullif(trim(p_tracking_url), ''), tracking_url)
    where id = p_order_id;
    if not exists (select 1 from public.orders where id = p_order_id and tracking_number is not null) then
      raise exception 'tracking_required';
    end if;
  end if;

  o := public._apply_order_stage(p_order_id, p_to, 'admin', auth.uid(), p_note);
  return o.stage;
end;
$$;

create or replace function public.admin_update_order(
  p_order_id uuid, p_admin_note text, p_tracking_carrier text, p_tracking_number text, p_tracking_url text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  update public.orders set
    admin_note = coalesce(p_admin_note, admin_note),
    tracking_carrier = case when p_tracking_carrier is null then tracking_carrier else nullif(trim(p_tracking_carrier), '') end,
    tracking_number = case when p_tracking_number is null then tracking_number
                           when stage in ('dispatched', 'delivered') then coalesce(nullif(trim(p_tracking_number), ''), tracking_number)
                           else nullif(trim(p_tracking_number), '') end,
    tracking_url = case when p_tracking_url is null then tracking_url else nullif(trim(p_tracking_url), '') end
  where id = p_order_id;
  if not found then raise exception 'order_not_found'; end if;
end;
$$;

create or replace function public.admin_create_refund(
  p_order_id uuid, p_amount_paise bigint, p_reason text, p_idempotency_key uuid
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.refunds;
begin
  perform public._require_admin();
  perform 1 from public.orders where id = p_order_id for update;
  if not found then raise exception 'order_not_found'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'reason_required'; end if;
  r := public._create_refund(p_order_id, p_amount_paise, trim(p_reason), auth.uid(), p_idempotency_key);
  return r.id;
end;
$$;

create or replace function public.admin_retry_refund(p_refund_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r public.refunds;
begin
  perform public._require_admin();
  select * into r from public.refunds where id = p_refund_id;
  if not found or r.status <> 'failed' then raise exception 'invalid_transition'; end if;
  -- The provider already paid this one out (needs_review); retrying would pay twice.
  if r.provider_refund_id is not null then raise exception 'refund_needs_review'; end if;
  perform 1 from public.orders where id = r.order_id for update;
  -- A failed refund released its balance; another refund may have used it since.
  if r.amount_paise > coalesce(public._refundable_paise(r.order_id), 0) then
    raise exception 'refund_exceeds_paid';
  end if;
  update public.refunds set status = 'pending', attempts = 0, next_attempt_at = now(), last_error = null
  where id = p_refund_id and status = 'failed';
end;
$$;

create or replace function public.admin_resolve_damage(p_report_id uuid, p_status text, p_note text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  if p_status not in ('approved', 'rejected') then raise exception 'invalid_status'; end if;
  update public.damage_reports
  set status = p_status, resolution_note = coalesce(left(trim(p_note), 2000), ''),
      resolved_by = auth.uid(), resolved_at = now()
  where id = p_report_id and status = 'open';
  if not found then raise exception 'report_not_open'; end if;
end;
$$;

create or replace function public.admin_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_month_start timestamptz := date_trunc('month', now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata';
  v jsonb;
begin
  perform public._require_admin();
  select jsonb_build_object(
    'stage_counts', coalesce((select jsonb_object_agg(stage, n) from (
        select stage, count(*) as n from public.orders group by stage) s), '{}'::jsonb),
    'revenue_month_paise', (select coalesce(sum(total_paise - refunded_paise), 0) from public.orders
        where placed_at >= v_month_start and payment_status <> 'pending'),
    'orders_month', (select count(*) from public.orders where placed_at >= v_month_start),
    'pending_confirmations', (select count(*) from public.orders where stage = 'awaiting_confirmation'),
    'awaiting_review', (select count(*) from public.orders where stage = 'placed'),
    'open_consultations', (select count(*) from public.consultations where status in ('new', 'contacted')),
    'open_damage_reports', (select count(*) from public.damage_reports where status = 'open'),
    'refunds_due', (select jsonb_build_object('count', count(*), 'amount_paise', coalesce(sum(amount_paise), 0),
        'failed', count(*) filter (where status = 'failed'))
        from public.refunds where status in ('pending', 'failed')),
    'top_pieces', coalesce((select jsonb_agg(t) from (
        select i.product_id, max(i.product_name) as name, sum(i.quantity) as quantity, sum(i.line_total_paise) as revenue_paise
        from public.order_items i join public.orders o on o.id = i.order_id
        where o.placed_at >= now() - interval '90 days' and o.stage <> 'cancelled'
        group by i.product_id order by sum(i.quantity) desc, max(i.product_name) limit 5) t), '[]'::jsonb),
    'outbox', (select jsonb_build_object(
        'pending', count(*) filter (where status in ('pending', 'sending')),
        'dead', count(*) filter (where status = 'dead'),
        'oldest_pending_seconds', coalesce(extract(epoch from now() - min(created_at) filter (where status in ('pending', 'sending'))), 0))
        from public.email_outbox where status <> 'sent')
  ) into v;
  return v;
end;
$$;

-- Keyset pagination on UUIDv7 id (time-ordered). One query, items counted in a grouped join.
create or replace function public.admin_list_orders(
  p_stage text, p_query text, p_before_id uuid, p_limit integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  q text := nullif(lower(trim(coalesce(p_query, ''))), '');
  v jsonb;
begin
  perform public._require_admin();
  select coalesce(jsonb_agg(r order by r.id desc), '[]'::jsonb) into v
  from (
    select o.id, o.reference, o.created_at, o.placed_at, o.full_name, o.email, o.phone, o.stage,
           o.payment_status, o.total_paise, o.refunded_paise,
           (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id) as pieces
    from public.orders o
    where (p_stage is null or o.stage = p_stage)
      and (p_before_id is null or o.id < p_before_id)
      and (q is null or lower(o.reference || ' ' || o.email || ' ' || o.full_name)
                        like '%' || replace(replace(replace(q, '\', '\\'), '%', '\%'), '_', '\_') || '%')
    order by o.id desc
    limit least(greatest(coalesce(p_limit, 25), 1), 100)
  ) r;
  return v;
end;
$$;

create or replace function public.admin_list_customers(
  p_query text, p_before_created timestamptz, p_before_user uuid, p_limit integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  q text := nullif(lower(trim(coalesce(p_query, ''))), '');
  v jsonb;
begin
  perform public._require_admin();
  select coalesce(jsonb_agg(r order by r.created_at desc, r.user_id desc), '[]'::jsonb) into v
  from (
    select p.user_id, p.email, p.full_name, p.phone, p.created_at,
           coalesce(agg.orders, 0) as orders,
           coalesce(agg.spent_paise, 0) as spent_paise,
           agg.last_order_at
    from public.profiles p
    left join lateral (
      select count(*) as orders,
             sum(o.total_paise - o.refunded_paise) filter (where o.payment_status <> 'pending') as spent_paise,
             max(o.created_at) as last_order_at
      from public.orders o where o.user_id = p.user_id
    ) agg on true
    where (p_before_created is null or (p.created_at, p.user_id) < (p_before_created, p_before_user))
      and (q is null or lower(p.email) like '%' || q || '%' or lower(p.full_name) like '%' || q || '%'
           or p.phone like '%' || q || '%')
    order by p.created_at desc, p.user_id desc
    limit least(greatest(coalesce(p_limit, 25), 1), 100)
  ) r;
  return v;
end;
$$;

create or replace function public.admin_export_orders(p_from timestamptz, p_to timestamptz, p_after_id uuid, p_limit integer)
returns table (
  id uuid, reference text, created_at timestamptz, placed_at timestamptz, stage text, payment_status text,
  full_name text, email text, phone text, shipping_address text, total_paise bigint, refunded_paise bigint,
  items text, tracking_carrier text, tracking_number text
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  return query
  select o.id, o.reference, o.created_at, o.placed_at, o.stage, o.payment_status, o.full_name, o.email,
         o.phone, o.shipping_address, o.total_paise, o.refunded_paise,
         (select string_agg(i.quantity || ' × ' || i.product_name || ' (' || i.colour || ', ' || i.size || ')', '; ' order by i.position)
          from public.order_items i where i.order_id = o.id),
         o.tracking_carrier, o.tracking_number
  from public.orders o
  where o.created_at >= p_from and o.created_at < p_to
    and (p_after_id is null or o.id > p_after_id)
  order by o.id
  limit least(greatest(coalesce(p_limit, 500), 1), 1000);
end;
$$;


-- ---------------------------------------------------------------------------
-- Admin reads of internal columns. Customers hold column-level SELECT only (see 0003), so
-- staff notes, refund reasons, provider errors and staff ids are reachable through these alone.
-- ---------------------------------------------------------------------------

create or replace function public.admin_order_detail(p_order_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v jsonb;
begin
  perform public._require_admin();
  select to_jsonb(o) - 'request_hash' - 'idempotency_key' || jsonb_build_object(
    'order_items', coalesce((select jsonb_agg(to_jsonb(i) order by i.position)
                             from public.order_items i where i.order_id = o.id), '[]'::jsonb),
    'order_events', coalesce((select jsonb_agg(to_jsonb(e) order by e.id)
                              from public.order_events e where e.order_id = o.id), '[]'::jsonb),
    'payments', coalesce((select jsonb_agg(to_jsonb(p) order by p.created_at)
                          from public.payments p where p.order_id = o.id), '[]'::jsonb),
    'refunds', coalesce((select jsonb_agg(to_jsonb(r) - 'idempotency_key' order by r.created_at)
                         from public.refunds r where r.order_id = o.id), '[]'::jsonb),
    'damage_reports', coalesce((select jsonb_agg(to_jsonb(d) order by d.created_at)
                                from public.damage_reports d where d.order_id = o.id), '[]'::jsonb)
  )
  into v
  from public.orders o
  where o.id = p_order_id;
  if v is null then raise exception 'order_not_found'; end if;
  return v;
end;
$$;

-- Refunds that need attention (pending or failed), newest first, with the order reference.
create or replace function public.admin_refunds_attention()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  perform public._require_admin();
  return coalesce((
    select jsonb_agg(x order by x.created_at desc)
    from (
      select r.id, r.amount_paise, r.reason, r.status, r.last_error, r.attempts, r.created_at,
             r.provider_refund_id, jsonb_build_object('reference', o.reference) as orders
      from public.refunds r
      join public.orders o on o.id = r.order_id
      where r.status in ('pending', 'failed')
      order by r.created_at desc
      limit 100
    ) x
  ), '[]'::jsonb);
end;
$$;

-- Browser-written tables are capped per patron: the bag and wishlist are written directly
-- through PostgREST, outside the Worker's rate limiter.
create or replace function public._cap_patron_rows()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_limit integer := case tg_table_name when 'bag_items' then 50 else 200 end;
  v_count integer;
begin
  -- Serialise this patron's inserts so concurrent requests cannot overshoot the cap.
  perform pg_advisory_xact_lock(hashtextextended(tg_table_name || ':' || new.user_id::text, 0));
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name)
    into v_count using new.user_id;
  if v_count >= v_limit then
    raise exception 'too_many_items';
  end if;
  return new;
end;
$$;

create trigger bag_items_cap before insert on public.bag_items
  for each row execute function public._cap_patron_rows();
create trigger wishlist_items_cap before insert on public.wishlist_items
  for each row execute function public._cap_patron_rows();
