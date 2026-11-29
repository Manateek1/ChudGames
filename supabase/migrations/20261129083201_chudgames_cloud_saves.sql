create table public.chudgames_saves (
  user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  save_key text not null check (length(save_key) between 1 and 240),
  revision uuid not null,
  digest text not null check (digest ~ '^[0-9a-f]{64}$'),
  payload text not null check (octet_length(payload) between 1 and 12000000),
  updated_at timestamptz not null default now(),
  primary key (user_id, save_key)
);

alter table public.chudgames_saves enable row level security;
revoke all on public.chudgames_saves from public, anon, authenticated;
grant select, insert, update on public.chudgames_saves to authenticated;

create policy "Read own ChudGames saves" on public.chudgames_saves
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Create own ChudGames saves" on public.chudgames_saves
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own ChudGames saves" on public.chudgames_saves
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
