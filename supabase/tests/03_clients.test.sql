-- clients: members select, insert and rename their firm's clients. No delete in the pilot.
begin;
select plan(24);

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

-- aal1: the same member gets nothing.
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1', 'aal1');
select is_empty($$ select 1 from public.clients $$, 'aal1: no clients visible');
select throws_ok(
  $$ insert into public.clients (firm_id, name) values ('a0000000-0000-0000-0000-000000000000', 'Test Client X') $$,
  '42501', null, 'aal1: insert denied'
);
with u as (update public.clients set name = 'Renamed aal1' returning 1)
select is(count(*)::int, 0, 'aal1: update changes nothing') from u;

-- anon.
reset role;
select pg_temp.login_anon();
select throws_ok($$ select 1 from public.clients $$, '42501', null, 'anon: select denied');
select throws_ok(
  $$ insert into public.clients (firm_id, name) values ('a0000000-0000-0000-0000-000000000000', 'Test Client X') $$,
  '42501', null, 'anon: insert denied'
);
select throws_ok($$ update public.clients set name = 'Renamed' $$, '42501', null, 'anon: update denied');
select throws_ok($$ delete from public.clients $$, '42501', null, 'anon: delete denied');

-- Member of firm A, aal2.
reset role;
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select results_eq(
  $$ select id from public.clients $$,
  $$ values ('a0000000-0000-0000-0000-0000000000c1'::uuid) $$,
  'a member sees only their firm''s clients'
);
select lives_ok(
  $$ insert into public.clients (id, firm_id, name)
     values ('a0000000-0000-0000-0000-0000000000c2', 'a0000000-0000-0000-0000-000000000000', 'Test Client A2') $$,
  'a member can add a client to their firm'
);
select results_eq(
  $$ select created_by from public.clients where id = 'a0000000-0000-0000-0000-0000000000c2' $$,
  $$ values ('a0000000-0000-0000-0000-0000000000a1'::uuid) $$,
  'created_by defaults to the signed-in user'
);
select lives_ok(
  $$ update public.clients set name = 'Test Client A Renamed' where id = 'a0000000-0000-0000-0000-0000000000c1' $$,
  'a member can rename their firm''s client'
);
select results_eq(
  $$ select name from public.clients where id = 'a0000000-0000-0000-0000-0000000000c1' $$,
  $$ values ('Test Client A Renamed') $$,
  'the rename took effect'
);

-- Cross-firm.
select is_empty(
  $$ select 1 from public.clients where firm_id = 'b0000000-0000-0000-0000-000000000000' $$,
  'cross-firm: firm B''s clients are not visible'
);
select throws_ok(
  $$ insert into public.clients (firm_id, name) values ('b0000000-0000-0000-0000-000000000000', 'Test Client X') $$,
  '42501', null, 'cross-firm: insert into firm B denied'
);
with u as (
  update public.clients set name = 'Hijacked' where id = 'b0000000-0000-0000-0000-0000000000c1' returning 1
)
select is(count(*)::int, 0, 'cross-firm: update of firm B''s client changes nothing') from u;
select throws_ok(
  $$ delete from public.clients where id = 'a0000000-0000-0000-0000-0000000000c2' $$,
  '42501', null, 'delete denied, own firm included (none in the pilot)'
);

-- Defaults can't be forged; only name is updatable.
select throws_ok(
  $$ insert into public.clients (firm_id, name, created_by)
     values ('a0000000-0000-0000-0000-000000000000', 'Test Client X', 'a0000000-0000-0000-0000-0000000000a2') $$,
  '42501', null, 'inserting created_by denied'
);
select throws_ok(
  $$ insert into public.clients (firm_id, name, created_at)
     values ('a0000000-0000-0000-0000-000000000000', 'Test Client X', '2020-01-01') $$,
  '42501', null, 'inserting created_at denied'
);
select throws_ok(
  $$ update public.clients set id = gen_random_uuid() where id = 'a0000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'updating id denied'
);
select throws_ok(
  $$ update public.clients set firm_id = 'b0000000-0000-0000-0000-000000000000'
     where id = 'a0000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'updating firm_id denied'
);
select throws_ok(
  $$ update public.clients set created_by = 'a0000000-0000-0000-0000-0000000000a2'
     where id = 'a0000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'updating created_by denied'
);
select throws_ok(
  $$ update public.clients set created_at = '2020-01-01' where id = 'a0000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'updating created_at denied'
);

-- Checked as the owner: firm B's client and the aal1 attempt left no trace.
reset role;
select results_eq(
  $$ select name from public.clients where id = 'b0000000-0000-0000-0000-0000000000c1' $$,
  $$ values ('Test Client B') $$,
  'firm B''s client name is unchanged'
);
select is_empty(
  $$ select 1 from public.clients where name = 'Renamed aal1' $$,
  'the aal1 update changed nothing'
);

select * from finish();
rollback;
