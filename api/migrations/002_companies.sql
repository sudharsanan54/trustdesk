create table app.companies (
	id uuid primary key default gen_random_uuid(),
	name text not null check (name = btrim(name) and char_length(name) between 2 and 100),
	created_by uuid not null,
	-- One key per press of "Create company", so a retry never makes a second one.
	request_key uuid not null,
	created_at timestamptz not null default now(),
	unique (created_by, request_key)
);

create table app.memberships (
	company_id uuid not null references app.companies (id),
	user_id uuid not null,
	role text not null check (role in ('privacy_lead', 'security_lead', 'employee', 'auditor')),
	name text not null check (char_length(name) <= 200),
	email text not null check (char_length(email) <= 320),
	created_at timestamptz not null default now(),
	primary key (company_id, user_id)
);
create index on app.memberships (user_id);

-- The API sets this for one transaction. No value means no rows.
create function app.current_user_id() returns uuid
language sql stable set search_path = ''
as $$ select nullif(current_setting('app.user_id', true), '')::uuid $$;

-- Runs as the owner, because a row rule on memberships can't read memberships through itself.
create function app.my_company_ids() returns setof uuid
language sql stable security definer set search_path = ''
as $$ select company_id from app.memberships where user_id = app.current_user_id() $$;

alter table app.companies enable row level security;
alter table app.memberships enable row level security;

create policy members_read on app.companies for select to trustdesk_app
	using (id in (select app.my_company_ids()));
create policy members_read on app.memberships for select to trustdesk_app
	using (company_id in (select app.my_company_ids()));

-- Runs as the owner: a company and its first privacy lead must appear together, and nothing else may add either.
create function app.create_company(company_name text, key uuid, person_name text, person_email text) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
	person uuid := app.current_user_id();
	company uuid;
begin
	if person is null then
		raise exception 'no user' using errcode = 'insufficient_privilege';
	end if;
	perform pg_advisory_xact_lock(hashtextextended(person::text, 0));

	select id into company from app.companies where created_by = person and request_key = key;
	if found then
		return company;
	end if;
	if (select count(*) from app.companies where created_by = person) >= 3 then
		raise exception 'too many companies' using errcode = 'TD001';
	end if;

	insert into app.companies (name, created_by, request_key) values (company_name, person, key) returning id into company;
	insert into app.memberships (company_id, user_id, role, name, email)
	values (company, person, 'privacy_lead', person_name, person_email);
	return company;
end $$;

grant select (id, name, created_at) on app.companies to trustdesk_app;
grant select on app.memberships to trustdesk_app;
grant execute on function app.current_user_id(), app.my_company_ids(), app.create_company(text, uuid, text, text) to trustdesk_app;
