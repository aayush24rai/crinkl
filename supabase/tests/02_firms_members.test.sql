-- firms and firm_members: members read their own firm and their own membership; nobody writes them.
-- Onboarding: a signed-in aal2 user with no firm_members row sees and writes nothing.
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

-- Member of firm A, aal2.
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select results_eq(
  $$ select id from public.firms $$,
  $$ values ('a0000000-0000-0000-0000-000000000000'::uuid) $$,
  'a member sees only their own firm'
);
select results_eq(
  $$ select firm_id, user_id from public.firm_members $$,
  $$ values ('a0000000-0000-0000-0000-000000000000'::uuid, 'a0000000-0000-0000-0000-0000000000a1'::uuid) $$,
  'a member sees only their own firm_members row, not their colleagues'''
);
select is_empty(
  $$ select 1 from public.firms where id = 'b0000000-0000-0000-0000-000000000000' $$,
  'cross-firm: firm B is not visible'
);
select throws_ok($$ insert into public.firms (name) values ('Test Firm C') $$, '42501', null, 'firms: insert denied');
select throws_ok($$ update public.firms set name = 'Renamed' $$, '42501', null, 'firms: update denied');
select throws_ok($$ delete from public.firms $$, '42501', null, 'firms: delete denied');
select throws_ok(
  $$ insert into public.firm_members (firm_id, user_id)
     values ('a0000000-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-000000000000') $$,
  '42501', null, 'firm_members: insert into own firm denied'
);
select throws_ok(
  $$ insert into public.firm_members (firm_id, user_id)
     values ('b0000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'firm_members: adding yourself to another firm denied'
);
select throws_ok(
  $$ update public.firm_members set firm_id = 'b0000000-0000-0000-0000-000000000000' $$,
  '42501', null, 'firm_members: update denied'
);
select throws_ok($$ delete from public.firm_members $$, '42501', null, 'firm_members: delete denied');

-- Same user, aal1.
reset role;
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1', 'aal1');
select is_empty($$ select 1 from public.firms $$, 'aal1: firms not visible');
select is_empty($$ select 1 from public.firm_members $$, 'aal1: firm_members not visible');

-- anon.
reset role;
select pg_temp.login_anon();
select throws_ok($$ select 1 from public.firms $$, '42501', null, 'anon: firms select denied');
select throws_ok($$ select 1 from public.firm_members $$, '42501', null, 'anon: firm_members select denied');
select throws_ok($$ insert into public.firms (name) values ('Test Firm C') $$, '42501', null, 'anon: firms insert denied');
select throws_ok(
  $$ insert into public.firm_members (firm_id, user_id)
     values ('a0000000-0000-0000-0000-000000000000', 'e0000000-0000-0000-0000-000000000000') $$,
  '42501', null, 'anon: firm_members insert denied'
);

-- Onboarding: signed in with aal2 but no firm_members row yet. The owner gives e0 a draft in firm A,
-- so the upload below is denied by the membership check alone.
reset role;
insert into public.receipts (id, firm_id, client_id, created_by, storage_path)
values ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-000000000000',
        'a0000000-0000-0000-0000-0000000000c1', 'e0000000-0000-0000-0000-000000000000',
        'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000e1.jpg');
select pg_temp.login('e0000000-0000-0000-0000-000000000000');
select is_empty($$ select 1 from public.firms $$, 'no membership: no firms');
select is_empty($$ select 1 from public.firm_members $$, 'no membership: no firm_members rows');
select is_empty($$ select 1 from public.clients $$, 'no membership: no clients');
select is_empty($$ select 1 from public.receipts $$, 'no membership: no receipts');
select is_empty($$ select 1 from storage.objects $$, 'no membership: no objects');
select throws_ok(
  $$ insert into public.clients (firm_id, name)
     values ('a0000000-0000-0000-0000-000000000000', 'Test Client N') $$,
  '42501', null, 'no membership: client insert denied'
);
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000e2.jpg') $$,
  '42501', null, 'no membership: receipt insert denied'
);
select throws_ok(
  $$ insert into storage.objects (bucket_id, name)
     values ('receipts', 'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000e1.jpg') $$,
  '42501', null, 'no membership: upload to your own draft denied'
);

reset role;
select * from finish();
rollback;
