-- Fastprint Sales Competitor Benchmarking
-- Upgrade aman untuk tabel EXISTING di Supabase Anda:
--   - public.branches (id, name, city, created_at)
--   - public.sales_observers
--
-- Aman dijalankan berulang kali (idempotent) dan TIDAK menghapus data lama.
-- Jalankan script ini di Supabase Dashboard -> SQL Editor.

-- 1. Pastikan kolom status aktif tersedia di public.branches
alter table public.branches
  add column if not exists is_active boolean not null default true;

alter table public.branches
  add column if not exists is_default boolean not null default false;

-- Tandai 8 cabang bawaan sebagai dilindungi
update public.branches
set is_default = true, is_active = true
where lower(btrim(name)) in (
  'surabaya','jakarta','bandung','bekasi','makassar','medan','tangerang','malang'
);

-- Pastikan tidak ada duplikasi nama cabang (case-insensitive)
create unique index if not exists branches_name_lower_unique_idx
  on public.branches (lower(btrim(name)));

-- Trigger: cegah penghapusan 8 cabang bawaan langsung di level database
create or replace function public.fastprint_protect_default_branch()
returns trigger
language plpgsql
as $$
begin
  if old.is_default or lower(btrim(old.name)) in (
    'surabaya','jakarta','bandung','bekasi','makassar','medan','tangerang','malang'
  ) then
    raise exception 'Cabang bawaan (%) tidak boleh dihapus.', old.name;
  end if;
  return old;
end;
$$;

drop trigger if exists trg_fastprint_protect_default_branch on public.branches;
create trigger trg_fastprint_protect_default_branch
  before delete on public.branches
  for each row execute function public.fastprint_protect_default_branch();

-- 2. Pastikan izin akses & RLS untuk public.branches
grant select, insert, update, delete on public.branches to anon, authenticated;
alter table public.branches enable row level security;

drop policy if exists "branches_select_all" on public.branches;
create policy "branches_select_all"
  on public.branches for select
  to anon, authenticated
  using (true);

drop policy if exists "branches_insert_all" on public.branches;
create policy "branches_insert_all"
  on public.branches for insert
  to anon, authenticated
  with check (length(btrim(name)) > 0);

drop policy if exists "branches_update_all" on public.branches;
create policy "branches_update_all"
  on public.branches for update
  to anon, authenticated
  using (true)
  with check (length(btrim(name)) > 0);

drop policy if exists "branches_delete_custom" on public.branches;
create policy "branches_delete_custom"
  on public.branches for delete
  to anon, authenticated
  using (coalesce(is_default, false) = false);

-- 3. Buka akses & RLS untuk public.sales_observers
-- (Saat ini table public.sales_observers mengembalikan 42501 permission denied untuk role anon)
grant select, insert, update, delete on public.sales_observers to anon, authenticated;
alter table public.sales_observers enable row level security;

drop policy if exists "sales_observers_select_all" on public.sales_observers;
create policy "sales_observers_select_all"
  on public.sales_observers for select
  to anon, authenticated
  using (true);

drop policy if exists "sales_observers_insert_all" on public.sales_observers;
create policy "sales_observers_insert_all"
  on public.sales_observers for insert
  to anon, authenticated
  with check (true);

drop policy if exists "sales_observers_update_all" on public.sales_observers;
create policy "sales_observers_update_all"
  on public.sales_observers for update
  to anon, authenticated
  using (true)
  with check (true);

drop policy if exists "sales_observers_delete_all" on public.sales_observers;
create policy "sales_observers_delete_all"
  on public.sales_observers for delete
  to anon, authenticated
  using (true);

-- 4. Aktifkan Supabase Realtime untuk kedua tabel
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'branches'
    ) then
      alter publication supabase_realtime add table public.branches;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'sales_observers'
    ) then
      alter publication supabase_realtime add table public.sales_observers;
    end if;
  end if;
end;
$$;
