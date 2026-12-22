-- Casa Cimelio · 0003 · Row Level Security and grants
-- PostgREST is reachable by anyone holding the public anon key, so the database
-- itself is the wall: RLS on every table, functions executable only by the roles
-- that need them. A missing policy denies.

-- ---------------------------------------------------------------------------
-- Enable RLS everywhere
-- ---------------------------------------------------------------------------

alter table public.admin_emails            enable row level security;
alter table public.fabrics                 enable row level security;
alter table public.products                enable row level security;
alter table public.profiles                enable row level security;
alter table public.wishlist_items          enable row level security;
alter table public.bag_items               enable row level security;
alter table public.policy_settings         enable row level security;
alter table public.orders                  enable row level security;
alter table public.order_items             enable row level security;
alter table public.order_events            enable row level security;
alter table public.payments                enable row level security;
alter table public.payment_webhook_events  enable row level security;
alter table public.refunds                 enable row level security;
alter table public.damage_reports          enable row level security;
alter table public.consultations           enable row level security;
alter table public.waitlist_requests       enable row level security;
alter table public.audit_log               enable row level security;
alter table public.email_outbox            enable row level security;
alter table public.rate_limits             enable row level security;

-- ---------------------------------------------------------------------------
-- Table privileges: start from nothing, grant what each role needs.
-- (Supabase grants ALL on new public tables to anon/authenticated by default.)
-- ---------------------------------------------------------------------------

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
-- Future tables/sequences start closed too; each migration must grant explicitly.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;

grant select on public.products, public.fabrics to anon, authenticated;
grant insert, update on public.products, public.fabrics to authenticated;
grant delete on public.fabrics to authenticated;

grant select, update (full_name, phone) on public.profiles to authenticated;
grant select, insert, delete on public.wishlist_items to authenticated;
grant select, insert, update (colour, size, notes, monogram, quantity, fabric_id), delete on public.bag_items to authenticated;

-- Order data: column-level, so a patron reading their own rows through the API never sees
-- staff-only columns (admin_note, request_hash, idempotency_key, actor_user_id, resolved_by)
-- and never sees refunds at all. Admin screens read those via admin_order_detail /
-- admin_refunds_attention (security definer, _require_admin()).
grant select (
  id, reference, user_id, email, full_name, phone, shipping_address, stage, payment_status, currency,
  subtotal_paise, total_paise, refunded_paise, policy_snapshot, tracking_carrier, tracking_number,
  tracking_url, cancel_reason, payment_expires_at, placed_at, confirmation_requested_at, confirmed_at,
  cutting_at, production_at, quality_check_at, dispatched_at, delivered_at, cancelled_at, created_at, updated_at
) on public.orders to authenticated;
grant select on public.order_items to authenticated;
grant select (id, order_id, from_stage, to_stage, actor, note, created_at) on public.order_events to authenticated;
grant select (id, order_id, user_id, description, evidence_url, status, resolution_note, resolved_at, created_at)
  on public.damage_reports to authenticated;
grant select on public.payments, public.consultations, public.waitlist_requests,
                public.audit_log, public.policy_settings, public.admin_emails to authenticated;
grant update (status, admin_note) on public.consultations to authenticated;
grant update (
  pending_payment_minutes, production_start_hours, damage_report_hours, refund_processing_days,
  alteration_window_days, alteration_return_business_days, delivery_days_min, delivery_days_max,
  monogram_price_paise, grievance_officer_name, grievance_officer_email, grievance_officer_phone, inbox_email
) on public.policy_settings to authenticated;
grant select (id, template, to_email, status, attempts, last_error, created_at, sent_at, next_attempt_at)
  on public.email_outbox to authenticated;

-- ---------------------------------------------------------------------------
-- Policies  (auth.uid()/is_admin() wrapped in a scalar subquery: evaluated once per statement)
-- ---------------------------------------------------------------------------

-- Catalogue: drafts are invisible to the public.
create policy products_public_read on public.products
  for select to anon, authenticated
  using (status <> 'draft' or (select public.is_admin()));
create policy products_admin_insert on public.products
  for insert to authenticated with check ((select public.is_admin()));
create policy products_admin_update on public.products
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy fabrics_public_read on public.fabrics
  for select to anon, authenticated using (true);
create policy fabrics_admin_insert on public.fabrics
  for insert to authenticated with check ((select public.is_admin()));
create policy fabrics_admin_update on public.fabrics
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy fabrics_admin_delete on public.fabrics
  for delete to authenticated using ((select public.is_admin()));

-- Customers own their rows; admins can read.
create policy profiles_owner_read on public.profiles
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy profiles_owner_update on public.profiles
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create policy wishlist_owner_read on public.wishlist_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy wishlist_owner_insert on public.wishlist_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy wishlist_owner_delete on public.wishlist_items
  for delete to authenticated using (user_id = (select auth.uid()));

create policy bag_owner_read on public.bag_items
  for select to authenticated using (user_id = (select auth.uid()));
create policy bag_owner_insert on public.bag_items
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy bag_owner_update on public.bag_items
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy bag_owner_delete on public.bag_items
  for delete to authenticated using (user_id = (select auth.uid()));

-- Orders are written only by security-definer functions; owners and admins read.
create policy orders_owner_read on public.orders
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy order_items_owner_read on public.order_items
  for select to authenticated using (
    exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()))
    or (select public.is_admin()));
create policy order_events_owner_read on public.order_events
  for select to authenticated using (
    exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()))
    or (select public.is_admin()));
create policy refunds_owner_read on public.refunds
  for select to authenticated using (
    exists (select 1 from public.orders o where o.id = order_id and o.user_id = (select auth.uid()))
    or (select public.is_admin()));
create policy damage_reports_owner_read on public.damage_reports
  for select to authenticated using (user_id = (select auth.uid()) or (select public.is_admin()));

-- Admin-only reads / edits.
create policy payments_admin_read on public.payments
  for select to authenticated using ((select public.is_admin()));
create policy consultations_admin_read on public.consultations
  for select to authenticated using ((select public.is_admin()));
create policy consultations_admin_update on public.consultations
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy waitlist_admin_read on public.waitlist_requests
  for select to authenticated using ((select public.is_admin()));
create policy audit_admin_read on public.audit_log
  for select to authenticated using ((select public.is_admin()));
create policy settings_admin_read on public.policy_settings
  for select to authenticated using ((select public.is_admin()));
create policy settings_admin_update on public.policy_settings
  for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy admin_emails_admin_read on public.admin_emails
  for select to authenticated using ((select public.is_admin()));
create policy outbox_admin_read on public.email_outbox
  for select to authenticated using ((select public.is_admin()));

-- payment_webhook_events, rate_limits: no policies -> service role only.

-- ---------------------------------------------------------------------------
-- Function privileges: nothing is executable by default.
-- ---------------------------------------------------------------------------

revoke execute on all functions in schema public from public, anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

-- Used inside RLS policies and generated columns.
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.is_valid_monogram(jsonb) to anon, authenticated;
grant execute on function public.uuid_v7() to authenticated;

-- Public reads.
grant execute on function public.get_public_catalog() to anon, authenticated;
grant execute on function public.search_catalog(text) to anon, authenticated;
grant execute on function public.order_transition_allowed(text, text) to anon, authenticated;

-- Signed-in customers (each checks ownership).
grant execute on function public.customer_confirm_order(text) to authenticated;
grant execute on function public.customer_cancel_order(text, text) to authenticated;
grant execute on function public.customer_report_damage(text, text, text) to authenticated;

-- Admin workflows (each calls _require_admin()).
grant execute on function public.admin_set_order_stage(uuid, text, text, text, text, text) to authenticated;
grant execute on function public.admin_update_order(uuid, text, text, text, text) to authenticated;
grant execute on function public.admin_create_refund(uuid, bigint, text, uuid) to authenticated;
grant execute on function public.admin_retry_refund(uuid) to authenticated;
grant execute on function public.admin_retry_email(uuid) to authenticated;
grant execute on function public.admin_resolve_damage(uuid, text, text) to authenticated;
grant execute on function public.admin_dashboard() to authenticated;
grant execute on function public.admin_list_orders(text, text, uuid, integer) to authenticated;
grant execute on function public.admin_list_customers(text, timestamptz, uuid, integer) to authenticated;
grant execute on function public.admin_export_orders(timestamptz, timestamptz, uuid, integer) to authenticated;
grant execute on function public.admin_order_detail(uuid) to authenticated;
grant execute on function public.admin_refunds_attention() to authenticated;

-- Everything else (create_order, attach_payment, record_payment_captured, claim_*/complete_*/fail_*,
-- record_refund_result, expire_pending_orders, prune_housekeeping, hit_rate_limit,
-- submit_consultation, submit_waitlist, and every "_" helper) stays service-role only.
grant execute on all functions in schema public to service_role;
