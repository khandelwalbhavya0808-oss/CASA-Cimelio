-- Casa Cimelio · 0005 · Storage for catalogue images and cutouts
-- Public read (images are served on the storefront); writes only by admins.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('catalog', 'catalog', true, 8388608, array['image/webp', 'image/png', 'image/jpeg', 'image/avif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Upsert/list/remove read objects under RLS, so admins need SELECT too (public reads use the CDN URL).
create policy catalog_admin_select on storage.objects
  for select to authenticated
  using (bucket_id = 'catalog' and public.is_admin());

create policy catalog_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'catalog' and public.is_admin());

create policy catalog_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'catalog' and public.is_admin())
  with check (bucket_id = 'catalog' and public.is_admin());

create policy catalog_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'catalog' and public.is_admin());
