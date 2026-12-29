-- Business tables live here. Supabase's automatic data API only looks at "public".
create schema app;

revoke all on schema app from public;
grant usage on schema app to trustdesk_app;

-- Nobody can run a new function until a migration grants it.
alter default privileges revoke execute on functions from public;
