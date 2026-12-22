-- Casa Cimelio · 0006 · Product options, gallery and placeholder prices
--  · each piece has its own sizes, cloths (product_fabrics) and gallery photos;
--  · checkout accepts only a size / cloth / colour the piece really offers;
--  · every piece and cloth gets a placeholder price, flagged so it can be replaced in the admin.
-- Additive: new columns have defaults, nothing is dropped. The previous Worker keeps reading the
-- catalogue, but its orders without a cloth are refused, so deploy the matching app with it.

-- ---------------------------------------------------------------------------
-- Columns
-- ---------------------------------------------------------------------------

create or replace function public.is_valid_gallery(g jsonb)
returns boolean
language sql
immutable
set search_path = pg_catalog, pg_temp
as $$
  select case when jsonb_typeof(g) is distinct from 'array' then false
    else jsonb_array_length(g) <= 8 and not exists (
      select 1 from jsonb_array_elements(g) as i(v)
      where jsonb_typeof(v) <> 'object'
         or coalesce(v ->> 'url', '') !~ '^(https://|/)[^\s]+$'
         or length(v ->> 'url') > 1000
         or length(coalesce(v ->> 'alt', '')) not between 1 and 300
    ) end;
$$;
grant execute on function public.is_valid_gallery(jsonb) to anon, authenticated, service_role;

alter table public.products
  add column sizes text[] not null default array['S','M','L','XL','Made-to-Measure']::text[]
    check (cardinality(sizes) between 1 and 5 and sizes <@ array['S','M','L','XL','Made-to-Measure']::text[]),
  add column gallery jsonb not null default '[]'::jsonb check (public.is_valid_gallery(gallery)),
  add column price_is_placeholder boolean not null default false,
  add constraint products_placeholder_has_price check (not price_is_placeholder or price_paise is not null);

alter table public.fabrics
  add column surcharge_is_placeholder boolean not null default false,
  add constraint fabrics_placeholder_has_surcharge check (not surcharge_is_placeholder or surcharge_paise is not null);

-- ---------------------------------------------------------------------------
-- Which cloths each piece is offered in
-- ---------------------------------------------------------------------------

create table public.product_fabrics (
  product_id text not null references public.products (id) on delete cascade,
  fabric_id  text not null references public.fabrics (id) on delete cascade,
  primary key (product_id, fabric_id)
);
create index product_fabrics_fabric_idx on public.product_fabrics (fabric_id);

alter table public.product_fabrics enable row level security;
revoke all on public.product_fabrics from anon, authenticated;
grant select on public.product_fabrics to authenticated;
grant select, insert, update, delete on public.product_fabrics to service_role;
-- The storefront reads these through get_public_catalog(); only the admin reads the table.
create policy product_fabrics_admin_read on public.product_fabrics
  for select to authenticated using ((select public.is_admin()));

-- A piece is always offered in its own default cloth.
create or replace function public._link_default_fabric()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.product_fabrics (product_id, fabric_id) values (new.id, new.fabric_id)
  on conflict do nothing;
  return new;
end;
$$;
revoke execute on function public._link_default_fabric() from public, anon, authenticated;
create trigger products_link_default_fabric
  after insert or update of fabric_id on public.products
  for each row execute function public._link_default_fabric();

insert into public.product_fabrics (product_id, fabric_id)
select p.id, f.id from public.products p join public.fabrics f
  on f.id = p.fabric_id or p.category = any (f.offered_categories)
on conflict do nothing;

create or replace function public.admin_set_product_fabrics(p_product_id text, p_fabric_ids text[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_default text;
  v_wanted text[];
  v_before jsonb;
begin
  perform public._require_admin();
  select fabric_id into v_default from public.products where id = p_product_id for update;
  if not found then raise exception 'product_not_found'; end if;
  v_wanted := coalesce(p_fabric_ids, '{}') || v_default;

  select coalesce(jsonb_agg(fabric_id order by fabric_id), '[]'::jsonb) into v_before
  from public.product_fabrics where product_id = p_product_id;

  delete from public.product_fabrics where product_id = p_product_id and not (fabric_id = any (v_wanted));
  insert into public.product_fabrics (product_id, fabric_id)
  select distinct p_product_id, x from unnest(v_wanted) as x
  on conflict do nothing;

  insert into public.audit_log (actor_user_id, actor_email, action, table_name, row_id, before, after)
  select auth.uid(), nullif(auth.jwt() ->> 'email', ''), 'update', 'product_fabrics', p_product_id,
         jsonb_build_object('fabric_ids', v_before), jsonb_build_object('fabric_ids', a.ids)
  from (select coalesce(jsonb_agg(fabric_id order by fabric_id), '[]'::jsonb) as ids
        from public.product_fabrics where product_id = p_product_id) a
  where a.ids <> v_before;
end;
$$;
revoke execute on function public.admin_set_product_fabrics(text, text[]) from public, anon;
grant execute on function public.admin_set_product_fabrics(text, text[]) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Placeholder prices (only where no price was set; replace them in the admin)
-- ---------------------------------------------------------------------------

update public.products p set price_paise = v.paise, price_is_placeholder = true
from (values
  ('camel-tailored-overcoat',  2450000),
  ('espresso-knit-turtleneck',  950000),
  ('olive-knit-turtleneck',     950000),
  ('charcoal-flannel-trouser',  680000),
  ('sand-knit-polo',            890000),
  ('navy-knit-polo',            890000),
  ('bone-open-collar-polo',     850000),
  ('burgundy-vneck-sweater',    990000),
  ('moss-crewneck-sweater',     950000),
  ('navy-quarter-zip-sweater', 1090000),
  ('sky-twill-shirt',           750000)
) as v(id, paise)
where p.id = v.id and p.price_paise is null;

-- The archived summer pieces carried demonstration prices from the start.
update public.products set price_is_placeholder = true
where id in ('verdant-crest-tee','monogram-ground-tee','vine-placket-shirt','atelier-collar-shirt',
             'palm-drawstring-pant','terrace-easy-pant','colonnade-pleated-trouser','meridian-flat-trouser')
  and price_paise is not null;

update public.fabrics f set surcharge_paise = v.paise, surcharge_label = v.label, surcharge_is_placeholder = true
from (values
  ('extra-fine-merino',           0, 'Included'),
  ('giza-sea-island-twill',       0, 'Included'),
  ('worsted-wool-flannel',        0, 'Included'),
  ('wool-cashmere-overcoat',      0, 'Included'),
  ('merino-silk',             90000, '+₹900'),
  ('merino-cashmere',        120000, '+₹1,200'),
  ('wool-silk-cashmere',     180000, '+₹1,800')
) as v(id, paise, label)
where f.id = v.id and f.surcharge_paise is null;

-- "Care & price: to confirm" would contradict the price now shown beside it.
update public.products set construction_details = array_replace(construction_details, 'Care & price: to confirm', 'Care: to confirm')
where 'Care & price: to confirm' = any (construction_details);

-- ---------------------------------------------------------------------------
-- Functions (same as 0002 except where noted)
-- ---------------------------------------------------------------------------

-- Changed: publishes sizes, gallery and fabric_ids; placeholder flags stay private to the admin.
create or replace function public.get_public_catalog()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'products', coalesce((
      select jsonb_agg(to_jsonb(p) - 'search_text' - 'created_at' - 'updated_at' - 'price_is_placeholder'
        || jsonb_build_object('fabric_ids', coalesce((
             select jsonb_agg(pf.fabric_id order by f.sort_order, f.id)
             from public.product_fabrics pf join public.fabrics f on f.id = pf.fabric_id
             where pf.product_id = p.id), '[]'::jsonb))
        order by p.sort_order, p.id)
      from public.products p
      where p.status in ('published', 'archived')
    ), '[]'::jsonb),
    'fabrics', coalesce((
      select jsonb_agg(to_jsonb(f) - 'created_at' - 'updated_at' - 'surcharge_is_placeholder' order by f.sort_order, f.id)
      from public.fabrics f
    ), '[]'::jsonb),
    'settings', (
      select to_jsonb(s) - 'id' - 'updated_at' - 'inbox_email'
      from public.policy_settings s where s.id
    )
  );
$$;

-- Changed: size, cloth and colour must be a combination the piece offers; a cloth is required.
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
      position int, product_id text, fabric_id text, colour text, size text, monogram jsonb, quantity int,
      unit_base_paise bigint, unit_surcharge_paise bigint, unit_monogram_paise bigint)
  )
  select
    -- The piece must be on sale, and its size, cloth and colour must be a combination it offers.
    count(*) filter (where p.id is null or p.status <> 'published' or not p.available
                       or l.size is null or not (l.size = any (p.sizes))
                       or f.id is null
                       or not exists (select 1 from public.product_fabrics pf
                                      where pf.product_id = p.id and pf.fabric_id = f.id)
                       or not exists (select 1 from jsonb_array_elements(f.swatches) sw where sw ->> 'name' = l.colour)),
    count(*) filter (where p.price_paise is null or f.surcharge_paise is null),
    count(*) filter (where l.unit_base_paise is distinct from p.price_paise
                       or l.unit_surcharge_paise is distinct from f.surcharge_paise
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

-- Changed: dispatch also needs the courier's tracking link.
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
    if not exists (select 1 from public.orders where id = p_order_id and tracking_number is not null and tracking_url is not null) then
      raise exception 'tracking_required'; -- the dispatch email always carries a tracking link
    end if;
  end if;

  o := public._apply_order_stage(p_order_id, p_to, 'admin', auth.uid(), p_note);
  return o.stage;
end;
$$;
