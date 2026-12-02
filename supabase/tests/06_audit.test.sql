-- audit_log: one row per insert, update and delete on clients and receipts, with the right actor and
-- action; nobody signed in can read or change it; it never holds vendors, amounts or text.
begin;
select plan(14);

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

-- Start from an empty log: the fixtures above were written by the owner (actor null).
delete from public.audit_log;

select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select lives_ok(
  $$ insert into public.clients (id, firm_id, name)
     values ('a0000000-0000-0000-0000-0000000000c9', 'a0000000-0000-0000-0000-000000000000', 'Test Client Audit') $$,
  'client insert'
);
select lives_ok(
  $$ update public.clients set name = 'Test Client Audit Renamed' where id = 'a0000000-0000-0000-0000-0000000000c9' $$,
  'client update'
);
select lives_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000a9', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c9',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c9/a0000000-0000-0000-0000-0000000000a9.jpg') $$,
  'receipt insert'
);
select lives_ok(
  $$ update public.receipts set vendor = 'Synthetic Vendor Audit', total_cents = 98765
     where id = 'a0000000-0000-0000-0000-0000000000a9' $$,
  'receipt update'
);
select lives_ok(
  $$ delete from public.receipts where id = 'a0000000-0000-0000-0000-0000000000a9' $$,
  'receipt delete'
);

-- Signed-in users can't touch the log.
select throws_ok($$ select 1 from public.audit_log $$, '42501', null, 'authenticated: select denied');
select throws_ok(
  $$ insert into public.audit_log (firm_id, table_name, row_id, action)
     values ('a0000000-0000-0000-0000-000000000000', 'clients', gen_random_uuid(), 'insert') $$,
  '42501', null, 'authenticated: insert denied'
);
select throws_ok($$ update public.audit_log set action = 'insert' $$, '42501', null, 'authenticated: update denied');
select throws_ok($$ delete from public.audit_log $$, '42501', null, 'authenticated: delete denied');

reset role;
select pg_temp.login_anon();
select throws_ok($$ select 1 from public.audit_log $$, '42501', null, 'anon: select denied');

-- Clients have no delete for staff; the owner deletes in the dashboard (no auth.uid(), so actor is null).
reset role;
select lives_ok(
  $$ delete from public.clients where id = 'a0000000-0000-0000-0000-0000000000c9' $$,
  'client delete by the owner'
);

select results_eq(
  $$ select table_name, row_id, action, actor from public.audit_log order by id $$,
  $$ values
       ('clients', 'a0000000-0000-0000-0000-0000000000c9'::uuid, 'insert', 'a0000000-0000-0000-0000-0000000000a1'::uuid),
       ('clients', 'a0000000-0000-0000-0000-0000000000c9', 'update', 'a0000000-0000-0000-0000-0000000000a1'),
       ('receipts', 'a0000000-0000-0000-0000-0000000000a9', 'insert', 'a0000000-0000-0000-0000-0000000000a1'),
       ('receipts', 'a0000000-0000-0000-0000-0000000000a9', 'update', 'a0000000-0000-0000-0000-0000000000a1'),
       ('receipts', 'a0000000-0000-0000-0000-0000000000a9', 'delete', 'a0000000-0000-0000-0000-0000000000a1'),
       ('clients', 'a0000000-0000-0000-0000-0000000000c9', 'delete', null) $$,
  'exactly one audit row per write, with the right table, row, action and actor'
);
select is(
  (select array_agg(distinct firm_id) from public.audit_log),
  array['a0000000-0000-0000-0000-000000000000'::uuid],
  'every audit row carries the firm'
);
select is_empty(
  $$ select a.id from public.audit_log a
     where a::text ilike '%Synthetic Vendor%' or a::text like '%98765%' or a::text ilike '%Test Client%' $$,
  'no audit row holds a vendor, an amount or a client name'
);

select * from finish();
rollback;
