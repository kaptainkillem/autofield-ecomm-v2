-- V1 platform-managed baseline pieces that a public-schema dump omits.
-- Generated from the existing project catalog. No user or object data.
-- Apply immediately after supabase/baselines/v1-schema-only.sql.

begin;

-- Auth signup trigger
drop trigger if exists on_auth_user_created on auth.users;
CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW execute function public.handle_new_user();

-- Storage buckets
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('assets', 'assets', true, 5242880, array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']::text[])
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', true, null, null)
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('logos', 'logos', true, 2097152, null)
on conflict (id) do update set
  name = excluded.name,
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Storage policies
create policy "Assets delete by admin" on "storage"."objects" as permissive for delete to public using (((bucket_id = 'assets'::text) AND (auth.role() = 'authenticated'::text) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) AND ((storage.foldername(name))[1] = (current_workshop_id())::text)));
create policy "Assets insert by admin" on "storage"."objects" as permissive for insert to public with check (((bucket_id = 'assets'::text) AND (auth.role() = 'authenticated'::text) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) AND ((storage.foldername(name))[1] = (current_workshop_id())::text)));
create policy "Assets manage by super admin" on "storage"."objects" as permissive for all to public using (((bucket_id = 'assets'::text) AND is_super_admin()));
create policy "Assets read public" on "storage"."objects" as permissive for select to public using ((bucket_id = 'assets'::text));
create policy "Assets update by admin" on "storage"."objects" as permissive for update to public using (((bucket_id = 'assets'::text) AND (auth.role() = 'authenticated'::text) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text])) AND ((storage.foldername(name))[1] = (current_workshop_id())::text)));
create policy "Documents insert by admin" on "storage"."objects" as permissive for insert to public with check (((bucket_id = 'documents'::text) AND (auth.role() = 'authenticated'::text) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Documents read by workshop admin" on "storage"."objects" as permissive for select to public using (((bucket_id = 'documents'::text) AND (auth.role() = 'authenticated'::text) AND (is_super_admin() OR ((storage.foldername(name))[1] = (current_workshop_id())::text))));
create policy "Logos insert by admin" on "storage"."objects" as permissive for insert to public with check (((bucket_id = 'logos'::text) AND (auth.role() = 'authenticated'::text) AND (current_user_role() = ANY (ARRAY['admin'::text, 'super_admin'::text]))));
create policy "Logos read public" on "storage"."objects" as permissive for select to public using ((bucket_id = 'logos'::text));

commit;
