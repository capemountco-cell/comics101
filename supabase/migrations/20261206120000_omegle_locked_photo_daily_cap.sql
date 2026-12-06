-- Applied to the "kazaa" project (owmjaetntlnugtaelvkr) on 2026-12-06.
alter table omegle.wallets
  add column if not exists locked_photos_day date,
  add column if not exists locked_photos_used integer not null default 0;

-- Takes one of today's locked (blurred, unpaid) photos for a wallet; false when none are left.
create or replace function public.omegle_use_locked_photo(p_wallet uuid, p_per_day integer)
returns boolean
language plpgsql
security definer
set search_path to ''
as $$
declare w omegle.wallets%rowtype;
begin
  select * into w from omegle.wallets where id = p_wallet for update;
  if not found then return false; end if;
  if w.locked_photos_day is distinct from current_date then
    w.locked_photos_used := 0;
  end if;
  if w.locked_photos_used >= p_per_day then return false; end if;
  update omegle.wallets set locked_photos_day = current_date,
    locked_photos_used = w.locked_photos_used + 1 where id = p_wallet;
  return true;
end $$;

-- Gives it back when no photo came out (e.g. the model refused).
create or replace function public.omegle_return_locked_photo(p_wallet uuid)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  update omegle.wallets set locked_photos_used = greatest(locked_photos_used - 1, 0)
    where id = p_wallet and locked_photos_day = current_date;
end $$;

revoke all on function public.omegle_use_locked_photo(uuid, integer) from public, anon, authenticated;
revoke all on function public.omegle_return_locked_photo(uuid) from public, anon, authenticated;
grant execute on function public.omegle_use_locked_photo(uuid, integer) to service_role;
grant execute on function public.omegle_return_locked_photo(uuid) to service_role;
