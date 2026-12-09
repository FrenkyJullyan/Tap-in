-- ============================================================
-- Perbaikan integritas data absensi
-- Jalankan sekali di Supabase SQL Editor.
-- ============================================================

-- Satu peserta hanya boleh memiliki SATU baris absensi per tanggal.
-- Ini mencegah baris ganda kalau tombol absen tertekan dua kali / koneksi
-- terputus, sekaligus membuat pencarian "absensi hari ini" selalu akurat.
--
-- Catatan: kalau perintah ini gagal karena sudah ada duplikat, hapus dulu
-- baris ganda tersebut, lalu jalankan ulang file ini.
create unique index if not exists absensi_siswa_tanggal_unik
  on public.absensi (siswa_id, tanggal);

-- Mempercepat filter laporan berdasarkan tanggal.
create index if not exists absensi_tanggal_idx
  on public.absensi (tanggal);
