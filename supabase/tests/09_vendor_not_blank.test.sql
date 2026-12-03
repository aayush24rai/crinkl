-- Blank vendors: '' and whitespace-only are rejected, null and real names accepted, and the migration
-- turns existing blank vendors (confirmed receipts too) into null.
begin;
select plan(20);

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
grant execute on function pg_temp.violates(text, text) to authenticated;

-- Insert a draft for firm A's client as the signed-in user, with vendor given as an SQL literal.
create function pg_temp.insert_draft(id uuid, vendor_sql text) returns text language sql as $$
  select format($f$insert into public.receipts (id, firm_id, client_id, vendor, storage_path) values (%1$L, %2$L, %3$L, %4$s, %2$L || '/' || %3$L || '/' || %1$L || '.jpg')$f$,
    id, 'a0000000-0000-0000-0000-000000000000', 'a0000000-0000-0000-0000-0000000000c1', vendor_sql)
$$;
grant execute on function pg_temp.insert_draft(uuid, text) to authenticated;

select results_eq(
  $$ select (n.nspname || '.' || c.relname)::text collate "default", k.convalidated
     from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_namespace n on n.oid = c.relnamespace
     where k.conname = 'receipts_vendor_not_blank_check' $$,
  $$ values ('public.receipts', true) $$,
  'receipts_vendor_not_blank_check exists on public.receipts and is validated'
);

-- As an aal2 member of firm A, on drafts.
select pg_temp.login('a0000000-0000-0000-0000-0000000000a1');
select throws_ok(
  pg_temp.insert_draft('a0000000-0000-0000-0000-0000000000e9', v),
  '23514', pg_temp.violates('receipts', 'receipts_vendor_not_blank_check'), format('vendor: %s rejected on insert', d)
)
from (values
  (quote_literal(''), 'empty'),
  (quote_literal('   '), 'spaces only'),
  ($q$E'\t\n'$q$, 'tab and newline only')
) as v (v, d);
select throws_ok(
  format('update public.receipts set vendor = %L where id = %L', v, 'a0000000-0000-0000-0000-0000000000d2'),
  '23514', pg_temp.violates('receipts', 'receipts_vendor_not_blank_check'), format('vendor: %s rejected on update', d)
)
from (values ('', 'empty'), ('   ', 'spaces only')) as v (v, d);

select lives_ok(pg_temp.insert_draft('a0000000-0000-0000-0000-0000000000e1', 'null'), 'vendor: null accepted on insert');
select lives_ok(pg_temp.insert_draft('a0000000-0000-0000-0000-0000000000e2', quote_literal('Test Vendor')),
  'vendor: a real name accepted on insert');
select lives_ok(pg_temp.insert_draft('a0000000-0000-0000-0000-0000000000e3', quote_literal('  Test Vendor  ')),
  'vendor: a padded name accepted on insert');
select results_eq(
  $$ select id::text, vendor from public.receipts
     where id in ('a0000000-0000-0000-0000-0000000000e1', 'a0000000-0000-0000-0000-0000000000e2',
                  'a0000000-0000-0000-0000-0000000000e3') order by id $$,
  $$ values ('a0000000-0000-0000-0000-0000000000e1', null::text), ('a0000000-0000-0000-0000-0000000000e2', 'Test Vendor'),
            ('a0000000-0000-0000-0000-0000000000e3', '  Test Vendor  ') $$,
  'null, the real name and the padded name are saved unchanged (the database does not trim)'
);
select lives_ok(
  $$ update public.receipts set vendor = 'Test Vendor' where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  'vendor: a real name accepted on update'
);
select results_eq(
  $$ select vendor from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  $$ values ('Test Vendor') $$,
  'the real name is saved'
);
select lives_ok(
  $$ update public.receipts set vendor = null where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  'vendor: null accepted on update'
);
select results_eq(
  $$ select vendor from public.receipts where id = 'a0000000-0000-0000-0000-0000000000d2' $$,
  $$ values (null::text) $$,
  'the null vendor is saved'
);

-- The 200-character limit from 20261202120000_text_limits.sql still applies.
select lives_ok(
  format('update public.receipts set vendor = %L where id = %L', repeat('v', 200), 'a0000000-0000-0000-0000-0000000000d2'),
  'vendor: 200 characters still accepted'
);
select throws_ok(
  format('update public.receipts set vendor = %L where id = %L', repeat('v', 201), 'a0000000-0000-0000-0000-0000000000d2'),
  '23514', pg_temp.violates('receipts', 'receipts_vendor_length_check'),
  'vendor: 201 characters still rejected by the length check'
);

-- The conversion, as postgres. Put the database back in its pre-migration state: no check, blank
-- vendors on drafts and on confirmed f1. Triggers are off for this setup, so every row keeps its
-- updated_at at 2026-01-01. Clear the JWT claims too: a migration runs with none, so auth.uid() is null.
reset role;
select set_config('request.jwt.claims', '', true);
alter table public.receipts drop constraint receipts_vendor_not_blank_check;
alter table public.receipts disable trigger user;
update public.receipts set vendor = v.vendor, updated_at = '2026-01-01'
from (values
  ('a0000000-0000-0000-0000-0000000000d1'::uuid, ''),
  ('a0000000-0000-0000-0000-0000000000d2', E' \t'),
  ('a0000000-0000-0000-0000-0000000000f1', ''),
  ('a0000000-0000-0000-0000-0000000000d4', 'Test Vendor'),
  ('a0000000-0000-0000-0000-0000000000e3', '  Test Vendor  '),
  ('b0000000-0000-0000-0000-0000000000d1', null)
) as v (id, vendor)
where receipts.id = v.id;
alter table public.receipts enable trigger user;
create temp table audit_before as select max(id) as last_id from public.audit_log;

-- Re-run the migration as the CLI recorded it. Returns how many statements ran.
create function pg_temp.rerun_vendor_not_blank() returns int language plpgsql as $$
declare
  s text;
  n int := 0;
begin
  for s in
    select u.s from supabase_migrations.schema_migrations m, unnest(m.statements) with ordinality as u (s, i)
    where m.version = '20261202130000'
    order by u.i
  loop
    execute s;
    n := n + 1;
  end loop;
  return n;
end;
$$;
select is(pg_temp.rerun_vendor_not_blank(), 2, 'the migration re-runs: backfill and check');
select results_eq(
  $$ select id::text, vendor, status, updated_at > '2026-01-01' from public.receipts
     where id in ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000d2',
                  'a0000000-0000-0000-0000-0000000000d4', 'a0000000-0000-0000-0000-0000000000e3',
                  'a0000000-0000-0000-0000-0000000000f1', 'b0000000-0000-0000-0000-0000000000d1') order by id $$,
  $$ values ('a0000000-0000-0000-0000-0000000000d1', null::text, 'draft', true),
            ('a0000000-0000-0000-0000-0000000000d2', null, 'draft', true),
            ('a0000000-0000-0000-0000-0000000000d4', 'Test Vendor', 'draft', false),
            ('a0000000-0000-0000-0000-0000000000e3', '  Test Vendor  ', 'draft', false),
            ('a0000000-0000-0000-0000-0000000000f1', null, 'confirmed', true),
            ('b0000000-0000-0000-0000-0000000000d1', null, 'draft', false) $$,
  'blank vendors become null (confirmed f1 stays confirmed); null, real and padded vendors are not touched'
);
select results_eq(
  $$ select row_id::text, actor from public.audit_log
     where action = 'update' and id > (select last_id from audit_before)
       and row_id in ('a0000000-0000-0000-0000-0000000000d1', 'a0000000-0000-0000-0000-0000000000d2',
                      'a0000000-0000-0000-0000-0000000000d4', 'a0000000-0000-0000-0000-0000000000e3',
                      'a0000000-0000-0000-0000-0000000000f1', 'b0000000-0000-0000-0000-0000000000d1') order by row_id $$,
  $$ values ('a0000000-0000-0000-0000-0000000000d1', null::uuid), ('a0000000-0000-0000-0000-0000000000d2', null),
            ('a0000000-0000-0000-0000-0000000000f1', null) $$,
  'one update audit row with a null actor per converted receipt, none for untouched rows'
);
select throws_ok(
  $$ update public.receipts set vendor = '' where id = 'a0000000-0000-0000-0000-0000000000d4' $$,
  '23514', pg_temp.violates('receipts', 'receipts_vendor_not_blank_check'),
  'the check is back after the re-run'
);

select * from finish();
rollback;
