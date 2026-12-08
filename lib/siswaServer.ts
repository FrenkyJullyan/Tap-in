import type { SupabaseClient } from '@supabase/supabase-js';

export type SiswaRingkas = {
  id: number;
  nis: string;
  nama: string;
  id_sekolah: number;
};

/**
 * Cari peserta aktif berdasarkan NIS/ID absensi.
 * NIS disimpan huruf besar, tapi pencarian dibuat case-insensitive
 * supaya cocok dengan perilaku halaman portal magang.
 */
export async function findSiswaByNis(
  db: SupabaseClient,
  nis: unknown
): Promise<
  { siswa: SiswaRingkas; error: null } | { siswa: null; error: string }
> {
  const clean = String(nis ?? '').trim();
  if (!clean) return { siswa: null, error: 'Nomor ID Absensi wajib diisi.' };

  const { data, error } = await db
    .from('siswa')
    .select('id, nis, nama, id_sekolah, aktif')
    .ilike('nis', clean)
    .eq('aktif', true)
    .limit(1)
    .maybeSingle();

  if (error) {
    return {
      siswa: null,
      error: 'Gagal membaca data peserta: ' + error.message,
    };
  }

  if (!data) {
    return {
      siswa: null,
      error: 'ID Peserta tidak terdaftar atau dalam status nonaktif.',
    };
  }

  return {
    siswa: {
      id: Number(data.id),
      nis: data.nis,
      nama: data.nama,
      id_sekolah: Number(data.id_sekolah),
    },
    error: null,
  };
}
