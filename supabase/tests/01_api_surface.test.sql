-- API surface: tables, RLS on, exact grants, functions, policies, bucket settings.
begin;
select plan(104);

select tables_are('public', array['firms', 'firm_members', 'clients', 'receipts', 'audit_log']);

select ok(c.relrowsecurity, format('RLS is enabled on public.%s', c.relname))
from pg_class c
where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
order by c.relname;

select is_empty(
  $$ select viewname from pg_views where schemaname = 'public' $$,
  'public has no views'
);

-- Every column, so the explicit column grant lists below stay complete.
select columns_are('public', 'firms', array['id', 'name', 'created_at']);
select columns_are('public', 'firm_members', array['firm_id', 'user_id', 'created_at']);
select columns_are('public', 'clients', array['id', 'firm_id', 'name', 'created_by', 'created_at']);
select columns_are('public', 'receipts', array[
  'id', 'firm_id', 'client_id', 'vendor', 'receipt_date', 'total_cents', 'payment_method', 'card_last4',
  'card_brand', 'status', 'storage_path', 'created_by', 'created_at', 'updated_at', 'confirmed_at'
]);
-- No vendor, amount or text column in the audit log.
select columns_are('public', 'audit_log', array['id', 'firm_id', 'actor', 'table_name', 'row_id', 'action', 'at']);

-- Table grants.
select table_privs_are('public', t, 'anon', '{}'::text[], format('anon has no privileges on %s', t))
from unnest(array['firms', 'firm_members', 'clients', 'receipts', 'audit_log']) as t;

select table_privs_are('public', t, 'authenticated', p, format('authenticated table privileges on %s', t))
from (values
  ('firms', '{SELECT}'::text[]),
  ('firm_members', '{SELECT}'),
  ('clients', '{SELECT}'),
  ('receipts', '{SELECT,DELETE}'),
  ('audit_log', '{}')
) as v (t, p);

-- Column grants: anon gets nothing on any column of any public table.
select column_privs_are('public', c.table_name::name, c.column_name::name, 'anon', '{}'::text[],
  format('anon has no privileges on %s.%s', c.table_name, c.column_name))
from information_schema.columns c
where c.table_schema = 'public'
order by c.table_name, c.column_name;

-- Column grants: authenticated, the contract's exact list.
select column_privs_are('public', t, c, 'authenticated', p,
  format('authenticated column privileges on %s.%s', t, c))
from (values
  ('firms', 'id', '{SELECT}'::text[]),
  ('firms', 'name', '{SELECT}'),
  ('firms', 'created_at', '{SELECT}'),
  ('firm_members', 'firm_id', '{SELECT}'),
  ('firm_members', 'user_id', '{SELECT}'),
  ('firm_members', 'created_at', '{SELECT}'),
  ('clients', 'id', '{SELECT,INSERT}'),
  ('clients', 'firm_id', '{SELECT,INSERT}'),
  ('clients', 'name', '{SELECT,INSERT,UPDATE}'),
  ('clients', 'created_by', '{SELECT}'),
  ('clients', 'created_at', '{SELECT}'),
  ('receipts', 'id', '{SELECT,INSERT}'),
  ('receipts', 'firm_id', '{SELECT,INSERT}'),
  ('receipts', 'client_id', '{SELECT,INSERT}'),
  ('receipts', 'vendor', '{SELECT,INSERT,UPDATE}'),
  ('receipts', 'receipt_date', '{SELECT,INSERT,UPDATE}'),
  ('receipts', 'total_cents', '{SELECT,INSERT,UPDATE}'),
  ('receipts', 'payment_method', '{SELECT,INSERT,UPDATE}'),
  ('receipts', 'card_last4', '{SELECT,INSERT,UPDATE}'),
  ('receipts', 'card_brand', '{SELECT,INSERT,UPDATE}'),
  ('receipts', 'status', '{SELECT,INSERT,UPDATE}'),
  ('receipts', 'storage_path', '{SELECT,INSERT}'),
  ('receipts', 'created_by', '{SELECT}'),
  ('receipts', 'created_at', '{SELECT}'),
  ('receipts', 'updated_at', '{SELECT}'),
  ('receipts', 'confirmed_at', '{SELECT}'),
  ('audit_log', 'id', '{}'),
  ('audit_log', 'firm_id', '{}'),
  ('audit_log', 'actor', '{}'),
  ('audit_log', 'table_name', '{}'),
  ('audit_log', 'row_id', '{}'),
  ('audit_log', 'action', '{}'),
  ('audit_log', 'at', '{}')
) as v (t, c, p);

select sequence_privs_are('public', 'audit_log_id_seq', 'anon', '{}'::text[]);
select sequence_privs_are('public', 'audit_log_id_seq', 'authenticated', '{}'::text[]);

-- Functions. These queries also cover functions added later.
select is_empty(
  $$ select p.oid::regprocedure::text from pg_proc p
     where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute') $$,
  'no function in public is executable by anon'
);
select is_empty(
  $$ select p.oid::regprocedure::text || ' ' || r
     from pg_proc p cross join unnest(array['anon', 'authenticated']) as r
     where p.pronamespace = 'private'::regnamespace and has_function_privilege(r, p.oid, 'execute') $$,
  'no function in private is executable by anon or authenticated'
);
select set_eq(
  $$ select p.oid::regprocedure::text from pg_proc p
     where p.prosecdef and p.pronamespace::regnamespace::text not in (
       'pg_catalog', 'information_schema', 'pg_toast', 'auth', 'storage', 'vault', 'pgbouncer',
       'supabase_functions', 'supabase_migrations', 'extensions', 'graphql', 'graphql_public',
       'realtime', '_realtime') $$,
  $$ values ('private.audit_write()'), ('private.block_confirmed_photo_update()') $$,
  'the audit trigger and the confirmed-photo lock are the only security definer functions outside the platform schemas'
);
select ok(not has_schema_privilege('anon', 'private', 'usage'), 'anon has no usage on schema private');
select ok(not has_schema_privilege('authenticated', 'private', 'usage'), 'authenticated has no usage on schema private');

-- Policies: exactly these, so a stray permissive policy fails here.
select policies_are('public', 'firms', array['firms_select']);
select policies_are('public', 'firm_members', array['firm_members_select']);
select policies_are('public', 'clients', array['clients_select', 'clients_insert', 'clients_update']);
select policies_are('public', 'receipts', array['receipts_select', 'receipts_insert', 'receipts_update', 'receipts_delete']);
select policies_are('public', 'audit_log', '{}'::name[]);
select policies_are('storage', 'objects', array['receipts_objects_select', 'receipts_objects_insert', 'receipts_objects_delete']);

-- aal2 in every policy. Behaviour tests can't catch one missing: membership goes through
-- firm_members, whose own policy already requires aal2.
select is_empty(
  $$ select schemaname || '.' || tablename || ' ' || policyname from pg_policies
     where (schemaname = 'public' or (schemaname = 'storage' and tablename = 'objects'))
       and (roles <> '{authenticated}'
            or (qual is not null and qual not like '%''aal2''%')
            or (with_check is not null and with_check not like '%''aal2''%')) $$,
  'every policy is to authenticated and checks aal2 in using and with check'
);

select results_eq(
  $$ select public, allowed_mime_types, file_size_limit, versioning_status from storage.buckets where id = 'receipts' $$,
  $$ values (false, array['image/jpeg'], 2097152::bigint, 'DISABLED') $$,
  'receipts bucket is private, JPEG only, 2 MB, versioning off'
);
select has_trigger('storage', 'objects', 'receipts_lock_confirmed_photo', 'the confirmed-photo lock trigger exists');

select * from finish();
rollback;
