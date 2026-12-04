-- Private storage for pictures of manual pages shown in repair guides.
-- Files live at <user id>/<manual uid>/<page>.jpg; each person can only reach their own folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('manual-pages', 'manual-pages', false, 5242880, array['image/jpeg'])
on conflict (id) do nothing;

create policy "manual pages: read own" on storage.objects for select to authenticated
  using (bucket_id = 'manual-pages' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "manual pages: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'manual-pages' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "manual pages: replace own" on storage.objects for update to authenticated
  using (bucket_id = 'manual-pages' and (storage.foldername(name))[1] = (select auth.uid())::text)
  with check (bucket_id = 'manual-pages' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "manual pages: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'manual-pages' and (storage.foldername(name))[1] = (select auth.uid())::text);
