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
