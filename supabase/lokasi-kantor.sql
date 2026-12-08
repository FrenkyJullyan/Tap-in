-- ============================================================
-- Lokasi kantor (geofence absensi) + data lokasi pada absensi
-- Jalankan file ini di Supabase SQL Editor.
-- ============================================================

-- 1. Pengaturan lokasi kantor (hanya 1 baris, id = 1)
create table if not exists public.pengaturan (
  id integer primary key default 1,
  kantor_lat double precision,
  kantor_lng double precision,
  radius_m integer not null default 250,
  updated_at timestamptz not null default now(),
  constraint pengaturan_singleton check (id = 1)
);

insert into public.pengaturan (id)
values (1)
on conflict (id) do nothing;

-- 2. Simpan lokasi saat absen (untuk audit admin)
alter table public.absensi add column if not exists lokasi_lat double precision;
alter table public.absensi add column if not exists lokasi_lng double precision;
alter table public.absensi add column if not exists lokasi_akurasi_m double precision;
alter table public.absensi add column if not exists lokasi_jarak_m double precision;

-- 3. Hak akses
alter table public.pengaturan enable row level security;

drop policy if exists "pengaturan bisa dibaca" on public.pengaturan;
create policy "pengaturan bisa dibaca"
  on public.pengaturan for select
  using (true);

drop policy if exists "pengaturan diubah admin" on public.pengaturan;
create policy "pengaturan diubah admin"
  on public.pengaturan for update
  to authenticated
  using (true)
  with check (true);

drop policy if exists "pengaturan ditambah admin" on public.pengaturan;
create policy "pengaturan ditambah admin"
  on public.pengaturan for insert
  to authenticated
  with check (true);

grant select on public.pengaturan to anon, authenticated;
grant insert, update on public.pengaturan to authenticated;
