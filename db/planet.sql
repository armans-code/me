-- Shared trips for apps/planet, on Neon (plain Postgres). Safe to run again.
--
-- Only the server has this database's password; browsers never talk to it. The
-- site calls the functions below and nothing else, and every limit is enforced
-- here, so a bug in the site can't get around one.
--
--   per visitor, per day    20 new links     40 MB read or written
--   everyone, per day      300 new links    160 MB read or written
--   at any time          2,000 trips        250 kB each (about 500 MB in all)
--
-- That keeps a month inside Neon's free allowance (1 GB stored, 5 GB sent).

create table if not exists planet_trips (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{22}$'),
  doc jsonb not null check (octet_length(doc::text) <= 250000),
  version integer not null default 1,
  owner_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Trips nobody has opened for 180 days are removed to make room.
  opened_on date not null default current_date
);
create index if not exists planet_trips_opened_on on planet_trips (opened_on);

-- `visitor` is a keyed hash that changes daily, never an address.
create table if not exists planet_usage (
  day date not null default current_date,
  visitor text not null,
  links integer not null default 0,
  bytes bigint not null default 0,
  primary key (day, visitor)
);

-- Links that were turned off, so nobody who kept one can bring it back.
create table if not exists planet_ended (
  id text primary key,
  ended_on date not null default current_date
);

-- False when this would go over a daily limit; otherwise counts it.
create or replace function planet_charge(p_visitor text, p_links integer, p_bytes bigint)
returns boolean
language plpgsql as $$
begin
  -- One at a time, so requests sent together can't all see the same total.
  perform pg_advisory_xact_lock(hashtext('planet_charge'));
  if exists (
    select 1 from planet_usage u
    where u.day = current_date and (
      (u.visitor = p_visitor
        and (u.links + p_links > 20 or u.bytes + p_bytes > 40000000))
      or (u.visitor = 'everyone'
        and (u.links + p_links > 300 or u.bytes + p_bytes > 160000000))
    )
  ) then
    return false;
  end if;
  insert into planet_usage as u (visitor, links, bytes)
  values (p_visitor, p_links, p_bytes), ('everyone', p_links, p_bytes)
  on conflict (day, visitor) do update
    set links = u.links + excluded.links, bytes = u.bytes + excluded.bytes;
  return true;
end;
$$;

-- status: ok, same (p_known is still the latest), missing or limited.
create or replace function planet_load(p_id text, p_known integer, p_visitor text)
returns table (status text, version integer, doc jsonb)
language plpgsql as $$
declare
  t planet_trips;
begin
  select * into t from planet_trips where id = p_id;
  if not found then
    return query select 'missing', null::integer, null::jsonb;
    return;
  end if;
  if t.opened_on < current_date then
    update planet_trips set opened_on = current_date where id = p_id;
  end if;
  if t.version = p_known then
    return query select 'same', t.version, null::jsonb;
  elsif not planet_charge(p_visitor, 0, octet_length(t.doc::text)) then
    return query select 'limited', null::integer, null::jsonb;
  else
    return query select 'ok', t.version, t.doc;
  end if;
end;
$$;

-- Writes only on top of p_version; 0 creates the trip.
-- status: saved, conflict (with what's there now), missing, limited or full.
create or replace function planet_save(
  p_id text, p_doc jsonb, p_version integer, p_owner_hash text, p_visitor text
)
returns table (status text, version integer, doc jsonb)
language plpgsql as $$
declare
  t planet_trips;
  size bigint := octet_length(p_doc::text);
begin
  select * into t from planet_trips where id = p_id for update;

  if t.id is null and (
    p_version > 0 or exists (select 1 from planet_ended e where e.id = p_id)
  ) then
    return query select 'missing', null::integer, null::jsonb;
    return;
  end if;

  if t.id is not null and t.version <> p_version then
    if planet_charge(p_visitor, 0, octet_length(t.doc::text)) then
      return query select 'conflict', t.version, t.doc;
    else
      return query select 'limited', null::integer, null::jsonb;
    end if;
    return;
  end if;

  if p_version = 0 then
    -- One at a time, so two new links can't both take the last place.
    perform pg_advisory_xact_lock(hashtext('planet_new_link'));
    delete from planet_trips where opened_on < current_date - 180;
    delete from planet_usage where day < current_date - 7;
    if (select count(*) from planet_trips) >= 2000 then
      return query select 'full', null::integer, null::jsonb;
      return;
    end if;
  end if;

  if not planet_charge(p_visitor, case when p_version = 0 then 1 else 0 end, size) then
    return query select 'limited', null::integer, null::jsonb;
    return;
  end if;

  if p_version = 0 then
    insert into planet_trips (id, doc, owner_hash) values (p_id, p_doc, p_owner_hash);
  else
    update planet_trips x
    set doc = p_doc, version = p_version + 1, updated_at = now(), opened_on = current_date
    where x.id = p_id;
  end if;
  return query select 'saved', p_version + 1, null::jsonb;
end;
$$;

-- What a chat app shows when a link is pasted. Tiny, so it isn't counted.
create or replace function planet_preview(p_id text)
returns table (name text, days integer, stops integer)
language sql stable as $$
  select
    left(t.doc->>'name', 300),
    jsonb_array_length(t.doc->'days'),
    (select coalesce(sum(jsonb_array_length(d->'stops')), 0)::integer
     from jsonb_array_elements(t.doc->'days') d)
  from planet_trips t where t.id = p_id;
$$;

create or replace function planet_delete(p_id text, p_owner_hash text)
returns boolean
language plpgsql as $$
begin
  delete from planet_trips where id = p_id and owner_hash = p_owner_hash;
  if not found then
    return false;
  end if;
  insert into planet_ended (id) values (p_id) on conflict do nothing;
  return true;
end;
$$;

-- Closed to every role but the owner, which only the site signs in as. This
-- matters because Neon can expose a database over the web to its own
-- `anonymous` and `authenticated` roles, and Postgres lets every role run a new
-- function unless told otherwise.
alter table planet_trips enable row level security;
alter table planet_usage enable row level security;
alter table planet_ended enable row level security;
do $$
declare
  r text;
begin
  for r in
    select 'public' union all
    select quote_ident(rolname) from pg_roles
    where rolname in ('anonymous', 'authenticated', 'anon')
  loop
    execute 'revoke all on planet_trips, planet_usage, planet_ended from ' || r;
    execute 'revoke all on function
      planet_charge(text, integer, bigint),
      planet_load(text, integer, text),
      planet_save(text, jsonb, integer, text, text),
      planet_preview(text),
      planet_delete(text, text) from ' || r;
  end loop;
end;
$$;
