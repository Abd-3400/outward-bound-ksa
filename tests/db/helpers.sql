-- Test helpers: act as a user (RLS applies) or as the service role.
create or replace function pg_temp.as_user(u uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', u::text, false);
  execute 'set role authenticated';
end $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', false);
end $$;
create or replace function pg_temp.mk_user(email text, r text default 'trainer', ops text default null, dept text default null) returns uuid
language plpgsql as $$
declare id uuid := gen_random_uuid();
begin
  insert into auth.users(id, email) values (id, email);
  insert into profiles(id, full_name, email, role, ops_role_id, department_id)
  values (id, email, email, r::user_role, (select x.id from roles x where x.key = ops), (select d.id from departments d where d.code = dept));
  return id;
end $$;
create or replace function pg_temp.expect_error(sql text, needle text default '') returns void language plpgsql as $$
begin
  begin execute sql; exception when others then
    if needle <> '' and position(needle in sqlerrm) = 0 then raise exception 'expected error "%" but got "%"', needle, sqlerrm; end if;
    return;
  end;
  raise exception 'expected an error for: %', sql;
end $$;
create or replace function pg_temp.check(ok boolean, msg text) returns void language plpgsql as $$
begin if not coalesce(ok, false) then raise exception 'FAILED: %', msg; end if; end $$;
