-- Storage, bucket receipts: uploads and deletes are tied to a draft row; a confirmed receipt's photo is locked.
begin;
select plan(29);

-- Synthetic fixtures. Every file in supabase/tests repeats this block: each runs in its own transaction.
--   Firm A  a0000000-0000-0000-0000-000000000000: users a1, a2; client A c1
--     receipts: d1 draft by a1 with photo, d2 draft by a1 without photo,
--               d4 draft by a2 without photo, f1 confirmed (cash) by a1 with photo
--   Firm B  b0000000-0000-0000-0000-000000000000: user b1; client B c1
--     receipts: d1 draft with photo, d2 draft without photo
--   User e0 is signed in but has no firm_members row yet (onboarding, before step 4).
insert into auth.users (id, email) values
  ('a0000000-0000-0000-0000-0000000000a1', 'a1@example.test'),
  ('a0000000-0000-0000-0000-0000000000a2', 'a2@example.test'),
  ('b0000000-0000-0000-0000-0000000000b1', 'b1@example.test'),
  ('e0000000-0000-0000-0000-000000000000', 'nofirm@example.test');
insert into public.firms (id, name) values
  ('a0000000-0000-0000-0000-000000000000', 'Test Firm A'),
  ('b0000000-0000-0000-0000-000000000000', 'Test Firm B');
insert into public.firm_members (firm_id, user_id) values
  ('a0000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000a1'),
  ('a0000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000a2'),
  ('b0000000-0000-0000-0000-000000000000', 'b0000000-0000-0000-0000-0000000000b1');
insert into public.clients (id, firm_id, name, created_by) values
  ('a0000000-0000-0000-0000-0000000000c1', 'a0000000-0000-0000-0000-000000000000', 'Test Client A',
   'a0000000-0000-0000-0000-0000000000a1'),
  ('b0000000-0000-0000-0000-0000000000c1', 'b0000000-0000-0000-0000-000000000000', 'Test Client B',
   'b0000000-0000-0000-0000-0000000000b1');
insert into public.receipts (id, firm_id, client_id, status, payment_method, created_by, storage_path,
                             created_at, updated_at)
select r.id, r.firm_id, r.client_id, r.status, case when r.status = 'confirmed' then 'cash' end, r.created_by,
       r.firm_id || '/' || r.client_id || '/' || r.id || '.jpg', '2026-01-01', '2026-01-01'
from (values
  ('a0000000-0000-0000-0000-0000000000d1'::uuid, 'a0000000-0000-0000-0000-000000000000'::uuid,
   'a0000000-0000-0000-0000-0000000000c1'::uuid, 'draft', 'a0000000-0000-0000-0000-0000000000a1'::uuid),
  ('a0000000-0000-0000-0000-0000000000d2', 'a0000000-0000-0000-0000-000000000000',
   'a0000000-0000-0000-0000-0000000000c1', 'draft', 'a0000000-0000-0000-0000-0000000000a1'),
  ('a0000000-0000-0000-0000-0000000000d4', 'a0000000-0000-0000-0000-000000000000',
   'a0000000-0000-0000-0000-0000000000c1', 'draft', 'a0000000-0000-0000-0000-0000000000a2'),
  ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-000000000000',
   'a0000000-0000-0000-0000-0000000000c1', 'confirmed', 'a0000000-0000-0000-0000-0000000000a1'),
  ('b0000000-0000-0000-0000-0000000000d1', 'b0000000-0000-0000-0000-000000000000',
   'b0000000-0000-0000-0000-0000000000c1', 'draft', 'b0000000-0000-0000-0000-0000000000b1'),
  ('b0000000-0000-0000-0000-0000000000d2', 'b0000000-0000-0000-0000-000000000000',
   'b0000000-0000-0000-0000-0000000000c1', 'draft', 'b0000000-0000-0000-0000-0000000000b1')
) as r (id, firm_id, client_id, status, created_by);
insert into storage.objects (bucket_id, name)
select 'receipts', storage_path from public.receipts
where id in ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000f1',
             'b0000000-0000-0000-0000-0000000000d1');

-- Call these as postgres (run `reset role` first). They act as a signed-in user or as anon.
create function pg_temp.login(uid uuid, aal text default 'aal2') returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  perform set_config('role', 'authenticated', true);
end;
$$;
create function pg_temp.login_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  perform set_config('role', 'anon', true);
end;
$$;
-- End of shared fixtures.

-- Storage blocks direct SQL deletes on storage.objects unless this is set; the Storage API sets it
-- itself. RLS still applies to every delete below.
set local storage.allow_delete_query = 'true';

-- An object under firm A's folder but firm B's client (only the owner can put one there).
insert into storage.objects (bucket_id, name)
values ('receipts', 'a0000000-0000-0000-0000-000000000000/b0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000e9.jpg');

-- aal1: the same member gets nothing.
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1', 'aal1');
select is_empty($$ select 1 from storage.objects where bucket_id = 'receipts' $$, 'aal1: no objects visible');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d2.jpg') $$,
  '42501', null, 'aal1: upload to own draft denied'
);
with d as (delete from storage.objects where bucket_id = 'receipts' returning 1)
select is(count(*)::int, 0, 'aal1: delete removes nothing') from d;

-- anon: storage.objects grants are the platform's, so only the policies stop anon.
reset role;
select pg_temp.login_anon();
select is_empty($$ select 1 from storage.objects where bucket_id = 'receipts' $$, 'anon: no objects visible');
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d2.jpg') $$,
  '42501', null, 'anon: upload denied'
);
with u as (update storage.objects set metadata = '{}' where bucket_id = 'receipts' returning 1)
select is(count(*)::int, 0, 'anon: update changes nothing') from u;
with d as (delete from storage.objects where bucket_id = 'receipts' returning 1)
select is(count(*)::int, 0, 'anon: delete removes nothing') from d;

-- The Storage API writes as service_role, which bypasses RLS. The lock trigger still stops it from
-- overwriting a confirmed receipt's photo (for example through a signed upload URL with upsert).
reset role;
set local role service_role;
select throws_ok(
  $$ update storage.objects set metadata = '{}'
     where name = 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000f1.jpg' $$,
  '42501', null, 'service_role: updating a confirmed receipt''s photo denied'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000f1.jpg')
     on conflict (bucket_id, name) where archived_at is null do update set metadata = '{}' $$,
  '42501', null, 'service_role: upsert over a confirmed receipt''s photo denied'
);
select lives_ok(
  $$ update storage.objects set metadata = '{}'
     where name = 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d1.jpg' $$,
  'service_role: a draft''s photo can still be replaced'
);
reset role;
select throws_ok(
  $$ update storage.objects set metadata = '{}'
     where name = 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000f1.jpg' $$,
  '42501', null, 'owner: updating a confirmed receipt''s photo denied too'
);

-- Member of firm A, aal2: cross-firm first.
reset role;
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select is_empty(
  $$ select 1 from storage.objects where name like 'b0000000-0000-0000-0000-000000000000/%' $$,
  'cross-firm: firm B''s objects are not visible'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'b0000000-0000-0000-0000-000000000000/b0000000-0000-0000-0000-0000000000c1/b0000000-0000-0000-0000-0000000000d2.jpg') $$,
  '42501', null, 'cross-firm: upload to firm B''s draft denied'
);
with d as (
  delete from storage.objects
  where name = 'b0000000-0000-0000-0000-000000000000/b0000000-0000-0000-0000-0000000000c1/b0000000-0000-0000-0000-0000000000d1.jpg'
  returning 1
)
select is(count(*)::int, 0, 'cross-firm: delete of firm B''s photo removes nothing') from d;

select is_empty(
  $$ select 1 from storage.objects where name like 'a0000000-0000-0000-0000-000000000000/b0000000-%' $$,
  'an object whose client segment isn''t a client of that firm is not visible'
);

-- What a member may do, and what stays locked.
select set_eq(
  $$ select name from storage.objects where bucket_id = 'receipts' $$,
  $$ values ('a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d1.jpg'),
            ('a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000f1.jpg') $$,
  'a member sees exactly their firm''s objects'
);
select lives_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000d3', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d3.jpg') $$,
  'upload order step 3: insert the draft row'
);
select lives_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d3.jpg') $$,
  'upload order step 4: upload to your own draft''s path'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000e9.jpg') $$,
  '42501', null, 'upload to a path with no draft row denied'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d4.jpg') $$,
  '42501', null, 'upload to another user''s draft denied'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000f1.jpg') $$,
  '42501', null, 're-uploading a confirmed receipt''s photo denied'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d1.jpg')
     on conflict (bucket_id, name) where archived_at is null do update set metadata = '{}' $$,
  '42501', null, 'upsert over an existing photo denied'
);
with u as (update storage.objects set metadata = '{}' where bucket_id = 'receipts' returning 1)
select is(count(*)::int, 0, 'update (overwrite) changes nothing') from u;
with d as (
  delete from storage.objects
  where name = 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000f1.jpg'
  returning 1
)
select is(count(*)::int, 0, 'a confirmed receipt''s photo can''t be deleted') from d;
with d as (delete from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d1' returning 1)
select is(count(*)::int, 0, 'a draft row can''t be deleted while its photo exists') from d;
with d as (
  delete from storage.objects
  where name = 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d1.jpg'
  returning 1
)
select is(count(*)::int, 1, 'deleting a draft: the photo first') from d;
with d as (delete from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d1' returning 1)
select is(count(*)::int, 1, 'deleting a draft: then the row') from d;

-- With no WHERE and no RETURNING, the select policy doesn't filter rows first, so this reaches the
-- delete policy for every object. It may remove firm A's draft photos (d3), nothing else.
select lives_ok($$ delete from storage.objects $$, 'an unfiltered delete runs');

-- Checked as the owner: the locked and cross-firm photos are still there.
reset role;
select set_eq(
  $$ select name from storage.objects where bucket_id = 'receipts' $$,
  $$ values ('a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000f1.jpg'),
            ('a0000000-0000-0000-0000-000000000000/b0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000e9.jpg'),
            ('b0000000-0000-0000-0000-000000000000/b0000000-0000-0000-0000-0000000000c1/b0000000-0000-0000-0000-0000000000d1.jpg') $$,
  'only firm A''s draft photos are gone; locked and cross-firm photos remain'
);

select * from finish();
rollback;
