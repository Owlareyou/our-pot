-- Our Pot (我們吃喝玩樂一直在花掉的金庫): tables and functions in BooJoe's Supabase project.
-- Safe to run again: it only creates what is missing and replaces the functions.
-- The tables can't be read or written with the public key (RLS on, no policies,
-- grants revoked). The page calls the pot_* functions, which check the passcode.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.pot_settings (
  id int primary key default 1 check (id = 1),
  passcode_hash text,
  set_at timestamptz
);
insert into public.pot_settings (id) values (1) on conflict (id) do nothing;

create table if not exists public.pot_entries (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('topup', 'expense')),
  amount int not null check (amount > 0 and amount <= 10000000),
  entry_date date not null check (entry_date between '2000-01-01' and '2100-12-31'),
  note text not null default '' check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.pot_failed_tries (
  at timestamptz not null default now()
);

alter table public.pot_settings enable row level security;
alter table public.pot_entries enable row level security;
alter table public.pot_failed_tries enable row level security;
revoke all on public.pot_settings, public.pot_entries, public.pot_failed_tries from public, anon, authenticated;

-- 'ok' | 'bad' | 'locked' | 'unset'. Records a failed try. Callers must return
-- (not raise) on anything but 'ok', or the failed try would be rolled back.
create or replace function public.pot_check(p text) returns text
language plpgsql security definer set search_path = public, extensions as $$
declare h text;
begin
  select passcode_hash into h from pot_settings where id = 1;
  if h is null then return 'unset'; end if;
  delete from pot_failed_tries where at < now() - interval '1 day';
  if (select count(*) from pot_failed_tries where at > now() - interval '10 minutes') >= 10 then
    return 'locked';
  end if;
  if p is not null and crypt(p, h) = h then return 'ok'; end if;
  insert into pot_failed_tries default values;
  return 'bad';
end $$;

create or replace function public.pot_entries_json() returns json
language sql security definer set search_path = public as $$
  select json_build_object('entries', coalesce(json_agg(json_build_object(
    'id', id, 'kind', kind, 'amount', amount, 'date', entry_date, 'note', note
  ) order by entry_date, id), '[]'::json))
  from pot_entries;
$$;

create or replace function public.pot_state() returns json
language sql security definer set search_path = public as $$
  select json_build_object('set', passcode_hash is not null) from pot_settings where id = 1;
$$;

create or replace function public.pot_setup(p text) returns json
language plpgsql security definer set search_path = public, extensions as $$
begin
  if p is null or char_length(p) < 4 or char_length(p) > 100 then
    return json_build_object('error', 'too_short');
  end if;
  update pot_settings set passcode_hash = crypt(p, gen_salt('bf', 8)), set_at = now()
   where id = 1 and passcode_hash is null;
  if not found then return json_build_object('error', 'already_set'); end if;
  return pot_entries_json();
end $$;

create or replace function public.pot_list(p text) returns json
language plpgsql security definer set search_path = public as $$
declare c text := pot_check(p);
begin
  if c <> 'ok' then return json_build_object('error', c); end if;
  return pot_entries_json();
end $$;

-- Adds an entry (entry_id null) or changes one. Returns all entries.
create or replace function public.pot_save(p text, entry_id bigint, kind text, amount int, entry_date date, note text)
returns json language plpgsql security definer set search_path = public as $$
declare c text := pot_check(p);
begin
  if c <> 'ok' then return json_build_object('error', c); end if;
  if kind not in ('topup', 'expense') or amount is null or amount <= 0 or amount > 10000000
     or entry_date is null or entry_date not between '2000-01-01' and '2100-12-31' then
    return json_build_object('error', 'invalid');
  end if;
  note := left(trim(coalesce(note, '')), 200);
  if entry_id is null then
    insert into pot_entries (kind, amount, entry_date, note) values (kind, amount, entry_date, note);
  else
    update pot_entries e set kind = pot_save.kind, amount = pot_save.amount,
      entry_date = pot_save.entry_date, note = pot_save.note, updated_at = now()
     where e.id = entry_id;
    if not found then return json_build_object('error', 'not_found'); end if;
  end if;
  return pot_entries_json();
end $$;

create or replace function public.pot_delete(p text, entry_id bigint) returns json
language plpgsql security definer set search_path = public as $$
declare c text := pot_check(p);
begin
  if c <> 'ok' then return json_build_object('error', c); end if;
  delete from pot_entries where id = entry_id;
  return pot_entries_json();
end $$;

revoke all on function public.pot_check(text), public.pot_entries_json() from public, anon, authenticated;
revoke all on function public.pot_state(), public.pot_setup(text), public.pot_list(text),
  public.pot_save(text, bigint, text, int, date, text), public.pot_delete(text, bigint) from public;
grant execute on function public.pot_state(), public.pot_setup(text), public.pot_list(text),
  public.pot_save(text, bigint, text, int, date, text), public.pot_delete(text, bigint) to anon, authenticated;
