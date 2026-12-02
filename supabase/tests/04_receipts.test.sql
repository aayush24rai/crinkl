-- receipts: members work on drafts; a confirmed receipt is locked; confirming needs the photo.
begin;
select plan(48);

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

-- A confirmed receipt with no photo (only the owner can make one), so the delete test below
-- reaches the status check rather than the photo check.
insert into public.receipts (id, firm_id, client_id, status, payment_method, created_by, storage_path)
values ('a0000000-0000-0000-0000-0000000000f2', 'a0000000-0000-0000-0000-000000000000',
        'a0000000-0000-0000-0000-0000000000c1', 'confirmed', 'cash', 'a0000000-0000-0000-0000-0000000000a1',
        'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000f2.jpg');

-- aal1: the same member gets nothing.
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1', 'aal1');
select is_empty($$ select 1 from public.receipts $$, 'aal1: no receipts visible');
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000d3', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d3.jpg') $$,
  '42501', null, 'aal1: insert denied'
);
with u as (update public.receipts set vendor = 'Synthetic Vendor' returning 1)
select is(count(*)::int, 0, 'aal1: update changes nothing') from u;
with d as (delete from public.receipts returning 1)
select is(count(*)::int, 0, 'aal1: delete removes nothing') from d;

-- anon.
reset role;
select pg_temp.login_anon();
select throws_ok($$ select 1 from public.receipts $$, '42501', null, 'anon: select denied');
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000d3', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d3.jpg') $$,
  '42501', null, 'anon: insert denied'
);
select throws_ok($$ update public.receipts set vendor = 'Synthetic Vendor' $$, '42501', null, 'anon: update denied');
select throws_ok($$ delete from public.receipts $$, '42501', null, 'anon: delete denied');

-- Member of firm A, aal2: cross-firm first.
reset role;
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select is_empty(
  $$ select 1 from public.receipts where firm_id = 'b0000000-0000-0000-0000-000000000000' $$,
  'cross-firm: firm B''s receipts are not visible'
);
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('b0000000-0000-0000-0000-0000000000d3', 'b0000000-0000-0000-0000-000000000000',
             'b0000000-0000-0000-0000-0000000000c1',
             'b0000000-0000-0000-0000-000000000000/b0000000-0000-0000-0000-0000000000c1/b0000000-0000-0000-0000-0000000000d3.jpg') $$,
  '42501', null, 'cross-firm: insert into firm B denied'
);
with u as (
  update public.receipts set vendor = 'Synthetic Vendor' where firm_id = 'b0000000-0000-0000-0000-000000000000' returning 1
)
select is(count(*)::int, 0, 'cross-firm: update of firm B''s receipts changes nothing') from u;
with d as (
  delete from public.receipts where id = 'b0000000-0000-0000-0000-0000000000d2' returning 1
)
select is(count(*)::int, 0, 'cross-firm: delete of firm B''s photo-less draft removes nothing') from d;

-- Edge cases: another firm's client (FK), and a storage_path that doesn't match the row (check).
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000d5', 'a0000000-0000-0000-0000-000000000000',
             'b0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/b0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d5.jpg') $$,
  '23503', null, 'a receipt can''t reference another firm''s client'
);
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000d5', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d1.jpg') $$,
  '23514', null, 'a storage_path that doesn''t match the row is rejected'
);

-- What a member may do.
select set_eq(
  $$ select id from public.receipts $$,
  $$ values ('a0000000-0000-0000-0000-0000000000d1'::uuid), ('a0000000-0000-0000-0000-0000000000d2'),
            ('a0000000-0000-0000-0000-0000000000d4'), ('a0000000-0000-0000-0000-0000000000f1'),
            ('a0000000-0000-0000-0000-0000000000f2') $$,
  'a member sees exactly their firm''s receipts'
);
select lives_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000d3', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d3.jpg') $$,
  'a member can add a draft receipt'
);
select results_eq(
  $$ select created_by, status from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d3' $$,
  $$ values ('a0000000-0000-0000-0000-0000000000a1'::uuid, 'draft') $$,
  'created_by and status take their defaults'
);
select lives_ok(
  $$ update public.receipts set vendor = 'Synthetic Vendor', receipt_date = '2026-01-02', total_cents = 1234
     where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  'a member can fill in a draft''s fields'
);
select ok(
  (select updated_at > '2026-01-01' from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d1'),
  'updated_at moves on update'
);
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, status, storage_path)
     values ('a0000000-0000-0000-0000-0000000000d5', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1', 'confirmed',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d5.jpg') $$,
  '42501', null, 'inserting a receipt as confirmed denied'
);

-- Defaults can't be forged.
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path, created_by)
     values ('a0000000-0000-0000-0000-0000000000d5', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d5.jpg',
             'a0000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'inserting created_by denied'
);
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path, created_at)
     values ('a0000000-0000-0000-0000-0000000000d5', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d5.jpg',
             '2020-01-01') $$,
  '42501', null, 'inserting created_at denied'
);
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path, updated_at)
     values ('a0000000-0000-0000-0000-0000000000d5', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d5.jpg',
             '2020-01-01') $$,
  '42501', null, 'inserting updated_at denied'
);

-- Only vendor, receipt_date, total_cents, the payment fields and status are updatable.
select throws_ok(
  format('update public.receipts set %I = %s where id = %L', c, v, 'a0000000-0000-0000-0000-0000000000d2'),
  '42501', null, format('updating %s denied', c)
)
from (values
  ('id', 'gen_random_uuid()'),
  ('firm_id', quote_literal('b0000000-0000-0000-0000-000000000000')),
  ('client_id', quote_literal('b0000000-0000-0000-0000-0000000000c1')),
  ('storage_path', quote_literal('x.jpg')),
  ('created_by', quote_literal('a0000000-0000-0000-0000-0000000000a2')),
  ('created_at', quote_literal('2020-01-01'))
) as v (c, v);

-- Confirming needs the photo: d2 has none.
select throws_ok(
  $$ update public.receipts set status = 'confirmed', payment_method = 'cash'
     where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  '42501', null, 'confirming a receipt with no photo denied'
);
-- An archived object (left by storage versioning) is not a photo.
reset role;
insert into storage.objects (bucket_id, name, archived_at)
values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d2.jpg', now());
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$ update public.receipts set status = 'confirmed', payment_method = 'cash'
     where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  '42501', null, 'an archived photo doesn''t count: confirming still denied'
);
with d as (delete from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d2' returning 1)
select is(count(*)::int, 1, 'a member can delete a draft that has no live photo') from d;
with d as (delete from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d1' returning 1)
select is(count(*)::int, 0, 'a draft whose photo still exists can''t be deleted') from d;

-- A delete marker (left by storage versioning) is not a photo either.
reset role;
insert into storage.objects (bucket_id, name, is_delete_marker)
values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000d4.jpg', true);
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$ update public.receipts set status = 'confirmed', payment_method = 'cash'
     where id = 'a0000000-0000-0000-0000-0000000000d4' $$,
  '42501', null, 'a delete marker doesn''t count: confirming denied'
);
with d as (delete from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d4' returning 1)
select is(count(*)::int, 1, 'a draft with only a delete marker at its path can be deleted') from d;

-- A confirmed receipt (f1) is locked.
with u as (
  update public.receipts set vendor = 'Synthetic Vendor' where id = 'a0000000-0000-0000-0000-0000000000f1' returning 1
)
select is(count(*)::int, 0, 'a confirmed receipt can''t be updated') from u;
with u as (
  update public.receipts set status = 'draft' where id = 'a0000000-0000-0000-0000-0000000000f1' returning 1
)
select is(count(*)::int, 0, 'a confirmed receipt can''t go back to draft') from u;
with d as (delete from public.receipts where id = 'a0000000-0000-0000-0000-0000000000f1' returning 1)
select is(count(*)::int, 0, 'a confirmed receipt can''t be deleted') from d;
with d as (delete from public.receipts where id = 'a0000000-0000-0000-0000-0000000000f2' returning 1)
select is(count(*)::int, 0, 'a confirmed receipt with no photo can''t be deleted either') from d;

-- Confirming a draft that has its photo works, and then it's locked too.
select lives_ok(
  $$ update public.receipts set status = 'confirmed', payment_method = 'cash'
     where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  'confirming a receipt with its photo works'
);
select results_eq(
  $$ select status from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  $$ values ('confirmed') $$,
  'the receipt is now confirmed'
);
with u as (
  update public.receipts set total_cents = 1 where id = 'a0000000-0000-0000-0000-0000000000d1' returning 1
)
select is(count(*)::int, 0, 'the just-confirmed receipt is locked') from u;

-- With no WHERE and no RETURNING, the select policy doesn't filter rows first, so this reaches the
-- delete policy for every row. It may remove firm A's photo-less drafts, nothing else.
select lives_ok($$ delete from public.receipts $$, 'an unfiltered delete runs');

-- Checked as the owner: the locked and cross-firm rows are unchanged.
reset role;
select results_eq(
  $$ select status, vendor, updated_at from public.receipts where id = 'a0000000-0000-0000-0000-0000000000f1' $$,
  $$ values ('confirmed', null::text, '2026-01-01'::timestamptz) $$,
  'the confirmed receipt is unchanged'
);
select results_eq(
  $$ select count(*)::int, count(vendor)::int from public.receipts where firm_id = 'b0000000-0000-0000-0000-000000000000' $$,
  $$ values (2, 0) $$,
  'firm B''s receipts are all there and unchanged'
);
select results_eq(
  $$ select total_cents from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  $$ values (1234::bigint) $$,
  'the just-confirmed receipt kept its total'
);
select set_eq(
  $$ select id from public.receipts where firm_id = 'a0000000-0000-0000-0000-000000000000' $$,
  $$ values ('a0000000-0000-0000-0000-0000000000d1'::uuid), ('a0000000-0000-0000-0000-0000000000f1'),
            ('a0000000-0000-0000-0000-0000000000f2') $$,
  'the unfiltered delete removed only firm A''s photo-less drafts'
);
select is_empty(
  $$ select 1 from public.receipts where vendor is not null and id <> 'a0000000-0000-0000-0000-0000000000d1' $$,
  'the aal1 and cross-firm updates changed nothing'
);

select * from finish();
rollback;
