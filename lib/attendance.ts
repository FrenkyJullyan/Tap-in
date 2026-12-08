import type { SupabaseClient } from '@supabase/supabase-js';
import { hitungKeterlambatan } from './kehadiran';

const TIMEZONE = 'Asia/Jakarta';

/** Ambil tanggal & jam WIB saat ini (server-side, tidak bergantung timezone server). */
export function getJakartaNow() {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());

  const value = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00';

  const tanggal = `${value('year')}-${value('month')}-${value('day')}`;
  const jam = `${value('hour')}:${value('minute')}:${value('second')}`;
  const hour = Number(value('hour'));

  return { tanggal, jam, hour };
}

export type AttendanceAction = 'masuk' | 'pulang' | 'lengkap' | 'izin_sakit' | 'butuh_alasan';

export type LokasiAbsen = {
  lat: number;
  lng: number;
  akurasi?: number | null;
  jarak?: number | null;
};

/** Kolom lokasi yang disimpan pada absensi (untuk audit admin). */
function kolomLokasi(lokasi?: LokasiAbsen | null) {
  if (!lokasi) return {};

  return {
    lokasi_lat: lokasi.lat,
    lokasi_lng: lokasi.lng,
    lokasi_akurasi_m: lokasi.akurasi ?? null,
    lokasi_jarak_m: lokasi.jarak ?? null,
  };
}

export type AttendanceResult = {
  action: AttendanceAction;
  jam: string;
  tanggal: string;
  message: string;
};

/**
 * Proses absensi hasil verifikasi sidik jari.
 * Aturan mengikuti alur portal magang:
 *  - belum ada absensi hari ini -> catat masuk
 *  - sudah masuk, belum pulang -> catat pulang
 *  - pulang sebelum 16:00 WIB -> wajib alasan (status pending ACC admin)
 *  - sudah lengkap / izin / sakit -> tidak diubah
 */
export async function processFingerprintAttendance(
  db: SupabaseClient,
  siswa: { id: number; id_sekolah: number; nama: string },
  alasanPulang?: string | null,
  lokasi?: LokasiAbsen | null
): Promise<AttendanceResult> {
  const now = getJakartaNow();

  const { data: existing, error } = await db
    .from('absensi')
    .select('*')
    .eq('siswa_id', siswa.id)
    .eq('tanggal', now.tanggal)
    .maybeSingle();

  if (error) throw error;

  // 1. Belum ada absensi -> masuk
  if (!existing) {
    const { error: insertError } = await db.from('absensi').insert([
      {
        siswa_id: siswa.id,
        sekolah_id: siswa.id_sekolah,
        tanggal: now.tanggal,
        jam_masuk: now.jam,
        jam_pulang: null,
        status_masuk: 'hadir',
        jenis_kehadiran: 'Hadir',
        keterangan: null,
        dokumen_perizinan: null,
        sumber: 'sidik_jari',
        ...kolomLokasi(lokasi),
      },
    ]);

    if (insertError) throw insertError;

    const keterlambatan = hitungKeterlambatan(now.jam);

    return {
      action: 'masuk',
      jam: now.jam,
      tanggal: now.tanggal,
      message:
        `Absen masuk tercatat pukul ${now.jam} WIB. Sidik jari terverifikasi.` +
        (keterlambatan.terlambat
          ? ` Anda terlambat ${keterlambatan.menit} menit (batas 08.00 WIB).`
          : ''),
    };
  }

  // 2. Sudah izin/sakit -> tidak perlu absen pulang
  if (['izin', 'sakit'].includes(existing.status_masuk)) {
    return {
      action: 'izin_sakit',
      jam: now.jam,
      tanggal: now.tanggal,
      message: `Hari ini status Anda tercatat "${existing.status_masuk}". Tidak perlu absen pulang.`,
    };
  }

  // 3. Sudah masuk, belum pulang -> pulang
  if (existing.jam_masuk && !existing.jam_pulang) {
    const pulangCepat = now.hour < 16;
    const alasan = (alasanPulang || '').trim();

    if (pulangCepat && !alasan) {
      return {
        action: 'butuh_alasan',
        jam: now.jam,
        tanggal: now.tanggal,
        message:
          'Absen pulang sebelum pukul 16.00 WIB wajib mencantumkan alasan.',
      };
    }

    const { error: updateError } = await db
      .from('absensi')
      .update({
        jam_pulang: now.jam,
        status_pulang: 'hadir',
        alasan_pulang_cepat: pulangCepat ? alasan : null,
        status_pulang_cepat: pulangCepat ? 'pending' : null,
        sumber: 'sidik_jari',
        ...kolomLokasi(lokasi),
      })
      .eq('id', existing.id);

    if (updateError) throw updateError;

    return {
      action: 'pulang',
      jam: now.jam,
      tanggal: now.tanggal,
      message: pulangCepat
        ? `Absen pulang pukul ${now.jam} WIB. Permintaan pulang cepat menunggu ACC Admin.`
        : `Absen pulang tercatat pukul ${now.jam} WIB. Terima kasih!`,
    };
  }

  // 4. Sudah lengkap
  return {
    action: 'lengkap',
    jam: now.jam,
    tanggal: now.tanggal,
    message: 'Absensi hari ini sudah lengkap (masuk & pulang).',
  };
}
