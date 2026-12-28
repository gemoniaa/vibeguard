-- How many AI answers each person got per day. Only the server can read or change it.
create table public.usage (
  day date not null default current_date,
  who text not null,
  used int not null default 0,
  primary key (day, who)
);
alter table public.usage enable row level security;
revoke all on public.usage from anon, authenticated;

create function public.take_quota(p_who text, p_user_limit int, p_total_limit int)
returns text language plpgsql security definer set search_path = '' as $$
declare mine int; total int;
begin
  perform pg_advisory_xact_lock(hashtext('vibeguard_quota'));
  select coalesce(sum(used), 0) into total from public.usage where day = current_date;
  if total >= p_total_limit then return 'total'; end if;
  select used into mine from public.usage where day = current_date and who = p_who;
  if coalesce(mine, 0) >= p_user_limit then return 'user'; end if;
  insert into public.usage (who, used) values (p_who, 1)
    on conflict (day, who) do update set used = public.usage.used + 1;
  return 'ok';
end $$;
revoke all on function public.take_quota(text, int, int) from public, anon, authenticated;
grant execute on function public.take_quota(text, int, int) to service_role;

-- One username per account, the same on desktop, website and mobile. A person can only touch their own row.
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select, insert, delete on public.profiles to authenticated;
grant update (username) on public.profiles to authenticated;
create policy "own profile read" on public.profiles for select to authenticated using ((select auth.uid()) = id);
create policy "own profile create" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
create policy "own profile change" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);
create policy "own profile delete" on public.profiles for delete to authenticated using ((select auth.uid()) = id);

-- A person can delete their own account (the profile goes with it), and ask which usernames are free.
create function public.delete_me() returns void language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid());
$$;
revoke all on function public.delete_me() from public, anon;
grant execute on function public.delete_me() to authenticated;

create function public.free_usernames(p_names text[]) returns text[] language sql security definer set search_path = '' as $$
  select coalesce(array_agg(n), '{}') from unnest(p_names[1:10]) as n
  where n ~ '^[a-z0-9_]{3,20}$' and not exists (select 1 from public.profiles where username = n);
$$;
revoke all on function public.free_usernames(text[]) from public, anon;
grant execute on function public.free_usernames(text[]) to authenticated;

-- A username can be changed once in 14 days.
alter table public.profiles add column username_changed_at timestamptz not null default now();
create function public.guard_username() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.username_changed_at := now();
  elsif new.username is distinct from old.username then
    if now() < old.username_changed_at + interval '14 days' then
      raise exception 'username can be changed once in 14 days' using errcode = 'P0001';
    end if;
    new.username_changed_at := now();
  end if;
  return new;
end $$;
create trigger guard_username before insert or update on public.profiles for each row execute function public.guard_username();
drop policy "own profile delete" on public.profiles;
revoke delete on public.profiles from authenticated;

-- A person's GitHub connection, encrypted by the github-link function. No app can read this table.
create table public.github_links (
  user_id uuid primary key references auth.users(id) on delete cascade,
  login text not null,
  secret text not null,
  updated_at timestamptz not null default now()
);
alter table public.github_links enable row level security;
revoke all on public.github_links from anon, authenticated;

alter table public.github_links add column gh_id bigint;
create index github_links_gh_id on public.github_links (gh_id);

-- One GitHub belongs to one VibeGuard account at a time.
create unique index github_links_one_owner on public.github_links (gh_id);

-- Past checks, the summary only (no code, no file names), so every device can show them.
create table public.past_checks (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (char_length(id) <= 40),
  at timestamptz not null,
  project text not null check (char_length(project) <= 200),
  total int not null,
  urgent int not null,
  gone int,
  fresh int,
  primary key (user_id, id)
);
alter table public.past_checks enable row level security;
revoke all on public.past_checks from anon, authenticated;
grant select, insert on public.past_checks to authenticated;
create policy "own checks read" on public.past_checks for select to authenticated using ((select auth.uid()) = user_id);
create policy "own checks add" on public.past_checks for insert to authenticated with check ((select auth.uid()) = user_id);

create function public.trim_past_checks() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.past_checks where user_id = new.user_id and id in
    (select id from public.past_checks where user_id = new.user_id order by at desc offset 50);
  return null;
end $$;
revoke all on function public.trim_past_checks() from public, anon, authenticated;
create trigger trim_past_checks after insert on public.past_checks for each row execute function public.trim_past_checks();

-- Usage counts are removed with the account, and otherwise after 30 days.
create or replace function public.delete_me() returns void language sql security definer set search_path = '' as $$
  delete from public.usage where who = 'acct:' || (select auth.uid())::text;
  delete from auth.users where id = (select auth.uid());
$$;
create function public.trim_usage() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.usage where day < current_date - 30;
  return null;
end $$;
revoke all on function public.trim_usage() from public, anon, authenticated;
create trigger trim_usage after insert on public.usage for each statement execute function public.trim_usage();

-- one answer is counted against every identity of the asker: account, GitHub, device, network
create function public.take_quota_keys(p_keys text[], p_limits int[], p_total_limit int)
returns text language plpgsql security definer set search_path = '' as $$
declare total int; i int; mine int;
begin
  perform pg_advisory_xact_lock(hashtext('vibeguard_quota'));
  select coalesce(sum(used), 0) into total from public.usage
    where day = current_date and who not like 'dev:%' and who not like 'ip:%' and who not like 'also:%';
  if total >= p_total_limit then return 'total'; end if;
  for i in 1 .. array_length(p_keys, 1) loop
    select used into mine from public.usage where day = current_date and who = p_keys[i];
    if coalesce(mine, 0) >= p_limits[i] then return 'user'; end if;
  end loop;
  insert into public.usage (who, used) select distinct k, 1 from unnest(p_keys) as k
    on conflict (day, who) do update set used = public.usage.used + 1;
  return 'ok';
end $$;
revoke all on function public.take_quota_keys(text[], int[], int) from public, anon, authenticated;
grant execute on function public.take_quota_keys(text[], int[], int) to service_role;
