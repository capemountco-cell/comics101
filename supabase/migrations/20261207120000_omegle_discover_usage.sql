-- Discover (swipe deck): free portraits, profile photos and voice hellos, capped per day for
-- each wallet (or, without one, a hash of the caller's IP) so free generation can't run away.
create table if not exists omegle.discover_usage (
  key text not null,
  kind text not null,
  day date not null default current_date,
  used integer not null default 0,
  primary key (key, kind)
);
alter table omegle.discover_usage enable row level security;

-- Takes one of today's free uses of a kind; false when the day's allowance is spent.
create or replace function public.omegle_take_discover(p_key text, p_kind text, p_per_day integer)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare u omegle.discover_usage%rowtype;
begin
  if p_key is null or length(p_key) > 80 or p_kind not in ('card', 'photo', 'hello') then
    return false;
  end if;
  insert into omegle.discover_usage as d (key, kind, day, used)
    values (p_key, p_kind, current_date, 0)
    on conflict (key, kind) do nothing;
  select * into u from omegle.discover_usage where key = p_key and kind = p_kind for update;
  if u.day is distinct from current_date then u.used := 0; end if;
  if u.used >= p_per_day then return false; end if;
  update omegle.discover_usage set day = current_date, used = u.used + 1
    where key = p_key and kind = p_kind;
  return true;
end $$;

-- Gives one back when nothing came out (e.g. the model refused).
create or replace function public.omegle_return_discover(p_key text, p_kind text)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  update omegle.discover_usage set used = greatest(used - 1, 0)
    where key = p_key and kind = p_kind and day = current_date;
end $$;

revoke all on function public.omegle_take_discover(text, text, integer) from public, anon, authenticated;
revoke all on function public.omegle_return_discover(text, text) from public, anon, authenticated;
grant execute on function public.omegle_take_discover(text, text, integer) to service_role;
grant execute on function public.omegle_return_discover(text, text) to service_role;
