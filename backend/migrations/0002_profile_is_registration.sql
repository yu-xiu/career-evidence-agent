-- Make `profiles` the single record of "this user signed up", and fix table grants.
-- Run in the Supabase SQL editor after 0001_init.sql.

-- 1. Grants -------------------------------------------------------------------
-- RLS decides *which rows* a role may touch, but a role still needs a plain
-- table grant to touch the table at all. Without these the API returns
-- "permission denied for table profiles".

grant usage on schema public to anon, authenticated, service_role;

grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all functions in schema public to service_role;

grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;

alter default privileges in schema public
  grant all on tables to service_role;
alter default privileges in schema public
  grant select, insert, update, delete on tables to authenticated;

-- 2. Drop the auto-profile trigger --------------------------------------------
-- It fired for *every* new auth user, including the one Supabase silently
-- creates when someone clicks "Sign in with Google" without an account. That
-- made a profile row meaningless as proof of signup. The backend now inserts
-- the row explicitly, only on the signup path (POST /account/register).

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists handle_new_user();

-- 3. Optional cleanup ----------------------------------------------------------
-- Auth users with no profile never completed signup. Uncomment to remove the
-- ones left over from testing; they can sign up again afterwards.
--
-- delete from auth.users u
--  where not exists (select 1 from public.profiles p where p.id = u.id);
