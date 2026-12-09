-- confirmed_at: set by a trigger when a draft is confirmed, never by a client, locked once set, null
-- for drafts; and the migration's backfill from the audit log, falling back to updated_at.
begin;
select plan(34);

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

-- The error for a named check on a table, so each rejection below proves which check fired.
create function pg_temp.violates(t text, c text) returns text language sql as $$
  select format('new row for relation "%s" violates check constraint "%s"', t, c)
$$;

-- Backfill. Runs first, before any login, so the audit trigger sees no user (as in the owner's
-- migration on the hosted project). Undo the migration, rebuild the state before it, then re-run the
-- migration's own recorded statements. They are recorded at `supabase db reset`: after editing the
-- migration, reset before `supabase test db`.
drop trigger receipts_check_receipt_date on public.receipts;
drop trigger receipts_set_confirmed_at on public.receipts;
drop function private.check_receipt_date();
drop function private.set_confirmed_at();
alter table public.receipts drop constraint receipts_confirmed_at_check;
alter table public.receipts drop column confirmed_at;

-- f2: confirmed, with staff audit updates. f3: confirmed, only a null-actor update (an owner
-- migration). d5: a draft with a staff update. f1 (fixtures): confirmed, no audit update at all.
insert into public.receipts (id, firm_id, client_id, status, payment_method, created_by, storage_path,
                             created_at, updated_at)
select r.id, 'a0000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000c1', r.status,
       case when r.status = 'confirmed' then 'cash' end, 'a0000000-0000-0000-0000-0000000000a1',
       'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/' || r.id || '.jpg',
       '2026-01-01', r.updated_at
from (values
  ('a0000000-0000-0000-0000-0000000000f2'::uuid, 'confirmed', '2026-04-01 12:00:00+00'::timestamptz),
  ('a0000000-0000-0000-0000-0000000000f3', 'confirmed', '2026-04-02 12:00:00+00'),
  ('a0000000-0000-0000-0000-0000000000d5', 'draft', '2026-04-03 12:00:00+00')
) as r (id, status, updated_at);
-- For f2 the backfill must pick the last staff update (02-05), not an earlier one, not a later
-- null-actor update, not a staff insert row, and not another table's row with the same id.
insert into public.audit_log (firm_id, actor, table_name, row_id, action, at)
select 'a0000000-0000-0000-0000-000000000000', a.actor, a.table_name, a.row_id, a.action, a.at
from (values
  ('a0000000-0000-0000-0000-0000000000a1'::uuid, 'receipts', 'a0000000-0000-0000-0000-0000000000f2'::uuid,
   'update', '2026-02-01 12:00:00+00'::timestamptz),
  ('a0000000-0000-0000-0000-0000000000a2', 'receipts', 'a0000000-0000-0000-0000-0000000000f2',
   'update', '2026-02-05 12:00:00+00'),
  (null, 'receipts', 'a0000000-0000-0000-0000-0000000000f2', 'update', '2026-03-01 12:00:00+00'),
  ('a0000000-0000-0000-0000-0000000000a1', 'receipts', 'a0000000-0000-0000-0000-0000000000f2',
   'insert', '2026-03-02 12:00:00+00'),
  ('a0000000-0000-0000-0000-0000000000a1', 'clients', 'a0000000-0000-0000-0000-0000000000f2',
   'update', '2026-03-03 12:00:00+00'),
  (null, 'receipts', 'a0000000-0000-0000-0000-0000000000f3', 'update', '2026-03-04 12:00:00+00'),
  ('a0000000-0000-0000-0000-0000000000a1', 'receipts', 'a0000000-0000-0000-0000-0000000000d5',
   'update', '2026-03-05 12:00:00+00')
) as a (actor, table_name, row_id, action, at);
create temp table audit_before as select max(id) as last_id from public.audit_log;

-- Re-run the migration as the CLI recorded it. Returns how many statements ran.
create function pg_temp.rerun_confirmed_at() returns int language plpgsql as $$
declare
  s text;
  n int := 0;
begin
  for s in
    select u.s from supabase_migrations.schema_migrations m, unnest(m.statements) with ordinality as u (s, i)
    where m.version = '20261208120000'
    order by u.i
  loop
    execute s;
    n := n + 1;
  end loop;
  return n;
end;
$$;
select is(pg_temp.rerun_confirmed_at(), 11, 'the migration re-runs: column, backfill, check and both triggers');
select results_eq(
  $$ select id::text, confirmed_at from public.receipts
     where id in ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-0000000000f2',
                  'a0000000-0000-0000-0000-0000000000f3', 'a0000000-0000-0000-0000-0000000000d1',
                  'a0000000-0000-0000-0000-0000000000d5') order by id $$,
  $$ values ('a0000000-0000-0000-0000-0000000000d1', null::timestamptz),
            ('a0000000-0000-0000-0000-0000000000d5', null),
            ('a0000000-0000-0000-0000-0000000000f1', '2026-01-01 00:00:00+00'),
            ('a0000000-0000-0000-0000-0000000000f2', '2026-02-05 12:00:00+00'),
            ('a0000000-0000-0000-0000-0000000000f3', '2026-04-02 12:00:00+00') $$,
  'backfill: last staff audit update, else updated_at, for confirmed receipts; drafts stay null'
);
select results_eq(
  $$ select id::text, updated_at from public.receipts
     where id in ('a0000000-0000-0000-0000-0000000000f1', 'a0000000-0000-0000-0000-0000000000f2',
                  'a0000000-0000-0000-0000-0000000000f3', 'a0000000-0000-0000-0000-0000000000d5') order by id $$,
  $$ values ('a0000000-0000-0000-0000-0000000000d5', '2026-04-03 12:00:00+00'::timestamptz),
            ('a0000000-0000-0000-0000-0000000000f1', '2026-01-01 00:00:00+00'),
            ('a0000000-0000-0000-0000-0000000000f2', '2026-04-01 12:00:00+00'),
            ('a0000000-0000-0000-0000-0000000000f3', '2026-04-02 12:00:00+00') $$,
  'backfill: updated_at does not move'
);
select results_eq(
  $$ select row_id::text, actor from public.audit_log
     where action = 'update' and id > (select last_id from audit_before) order by row_id $$,
  $$ values ('a0000000-0000-0000-0000-0000000000f1', null::uuid), ('a0000000-0000-0000-0000-0000000000f2', null),
            ('a0000000-0000-0000-0000-0000000000f3', null) $$,
  'backfill: one update audit row with a null actor per confirmed receipt, none for drafts'
);

-- Schema, as the re-run left it.
select col_type_is('public', 'receipts', 'confirmed_at', 'timestamp with time zone', 'confirmed_at is timestamptz');
select col_is_null('public', 'receipts', 'confirmed_at', 'confirmed_at is nullable');
select results_eq(
  $$ select k.convalidated from pg_constraint k
     where k.conrelid = 'public.receipts'::regclass and k.conname = 'receipts_confirmed_at_check' $$,
  $$ values (true) $$,
  'receipts_confirmed_at_check exists and is validated'
);
select has_trigger('public', 'receipts', 'receipts_set_confirmed_at', 'the confirmed_at trigger exists');
select has_trigger('public', 'receipts', 'receipts_check_receipt_date', 'the receipt_date range trigger exists again');
select is(
  (select prosecdef from pg_proc where oid = 'private.set_confirmed_at()'::regprocedure), false,
  'private.set_confirmed_at() is security invoker'
);

-- A client can't set confirmed_at: there is no column grant.
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select throws_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path, confirmed_at)
     values ('a0000000-0000-0000-0000-0000000000e9', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000e9.jpg',
             now()) $$,
  '42501', null, 'member: inserting confirmed_at denied'
);
select throws_ok(
  $$ update public.receipts set confirmed_at = now() where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  '42501', null, 'member: setting confirmed_at on a draft denied'
);
select throws_ok(
  $$ update public.receipts set confirmed_at = '2020-01-01' where id = 'a0000000-0000-0000-0000-0000000000f1' $$,
  '42501', null, 'member: setting confirmed_at on a confirmed receipt denied'
);

-- As a member: drafts have none, confirming sets it.
select lives_ok(
  $$ insert into public.receipts (id, firm_id, client_id, storage_path)
     values ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000e1.jpg') $$,
  'member: a new draft is inserted'
);
select is(
  (select confirmed_at from public.receipts where id = 'a0000000-0000-0000-0000-0000000000e1'), null,
  'a new draft has no confirmed_at'
);
select lives_ok(
  $$ update public.receipts set vendor = 'Test Vendor' where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  'member: a draft is edited'
);
select is(
  (select confirmed_at from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d1'), null,
  'an edited draft has no confirmed_at'
);
select lives_ok(
  $$ update public.receipts set payment_method = 'cash', status = 'confirmed'
     where id = 'a0000000-0000-0000-0000-0000000000d1' $$,
  'member: a draft with a photo is confirmed'
);
select is(
  (select confirmed_at from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d1'), now(),
  'confirming sets confirmed_at to the time of the confirm'
);

-- Others can't read it.
reset role;
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1', 'aal1');
select is_empty($$ select confirmed_at from public.receipts $$, 'aal1: no confirmed_at visible');
reset role;
select pg_temp.login('b0000000-0000-0000-0000-0000000000b1');
select is_empty(
  $$ select confirmed_at from public.receipts where firm_id = 'a0000000-0000-0000-0000-000000000000' $$,
  'cross-firm: firm A''s confirmed_at is not visible'
);
reset role;
select pg_temp.login_anon();
select throws_ok($$ select confirmed_at from public.receipts $$, '42501', null, 'anon: confirmed_at denied');

-- As postgres (the owner in the dashboard): the trigger still decides.
reset role;
select set_config('request.jwt.claims', '', true);
select lives_ok(
  $$ update public.receipts set vendor = 'Test Vendor' where id = 'a0000000-0000-0000-0000-0000000000f2' $$,
  'owner: a confirmed receipt is edited'
);
select is(
  (select confirmed_at from public.receipts where id = 'a0000000-0000-0000-0000-0000000000f2'),
  '2026-02-05 12:00:00+00'::timestamptz, 'owner: editing a confirmed receipt keeps confirmed_at'
);
select lives_ok(
  $$ update public.receipts set confirmed_at = '2030-01-01' where id = 'a0000000-0000-0000-0000-0000000000f2' $$,
  'owner: an update naming confirmed_at runs'
);
select is(
  (select confirmed_at from public.receipts where id = 'a0000000-0000-0000-0000-0000000000f2'),
  '2026-02-05 12:00:00+00'::timestamptz, 'owner: a confirmed_at value sent is ignored'
);
select lives_ok(
  $$ update public.receipts set status = 'draft' where id = 'a0000000-0000-0000-0000-0000000000f2' $$,
  'owner: a confirmed receipt is set back to draft'
);
select is(
  (select confirmed_at from public.receipts where id = 'a0000000-0000-0000-0000-0000000000f2'), null,
  'owner: back to draft clears confirmed_at'
);
select lives_ok(
  $$ update public.receipts set status = 'confirmed' where id = 'a0000000-0000-0000-0000-0000000000f2' $$,
  'owner: the receipt is confirmed again'
);
select is(
  (select confirmed_at from public.receipts where id = 'a0000000-0000-0000-0000-0000000000f2'), now(),
  'owner: confirming again sets confirmed_at to the time of the confirm'
);
select lives_ok(
  $$ insert into public.receipts (id, firm_id, client_id, status, payment_method, storage_path, created_by, confirmed_at)
     values ('a0000000-0000-0000-0000-0000000000e2', 'a0000000-0000-0000-0000-000000000000',
             'a0000000-0000-0000-0000-0000000000c1', 'confirmed', 'cash',
             'a0000000-0000-0000-0000-000000000000/a0000000-0000-0000-0000-0000000000c1/a0000000-0000-0000-0000-0000000000e2.jpg',
             'a0000000-0000-0000-0000-0000000000a1', '2020-01-01') $$,
  'owner: a confirmed receipt is inserted with a confirmed_at value'
);
select is(
  (select confirmed_at from public.receipts where id = 'a0000000-0000-0000-0000-0000000000e2'), now(),
  'owner: an inserted confirmed receipt gets the time of the insert, not the value sent'
);

-- The check holds even with the trigger off.
alter table public.receipts disable trigger receipts_set_confirmed_at;
select throws_ok(
  $$ update public.receipts set confirmed_at = null where id = 'a0000000-0000-0000-0000-0000000000f2' $$,
  '23514', pg_temp.violates('receipts', 'receipts_confirmed_at_check'),
  'check: a confirmed receipt without confirmed_at rejected'
);
select throws_ok(
  $$ update public.receipts set confirmed_at = now() where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  '23514', pg_temp.violates('receipts', 'receipts_confirmed_at_check'),
  'check: a draft with confirmed_at rejected'
);
alter table public.receipts enable trigger receipts_set_confirmed_at;

select * from finish();
rollback;
