import type { SupabaseClient } from '@supabase/supabase-js';

/** Batas akurasi GPS yang masih dianggap masuk akal (meter). */
const MAKS_AKURASI_M = 500;

export type Koordinat = { lat: number; lng: number };

export type LokasiKantor = {
  lat: number;
  lng: number;
  radius: number;
};

export type LokasiTerkirim = {
  lat: number;
  lng: number;
  akurasi?: number;
};

/** Jarak dua titik di permukaan bumi (meter) dengan rumus Haversine. */
export function jarakMeter(a: Koordinat, b: Koordinat) {
  const R = 6371000; // radius bumi (meter)
  const toRad = (deg: number) => (deg * Math.PI) / 180;

  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Ambil titik & radius kantor. `null` berarti geofence belum diatur. */
export async function getLokasiKantor(
  db: SupabaseClient
): Promise<LokasiKantor | null> {
  const { data, error } = await db
    .from('pengaturan')
    .select('kantor_lat, kantor_lng, radius_m')
    .eq('id', 1)
    .maybeSingle();

  if (error) throw error;
  if (!data || data.kantor_lat == null || data.kantor_lng == null) {
    return null;
  }

  const lat = Number(data.kantor_lat);
  const lng = Number(data.kantor_lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const radius = Number(data.radius_m);

  return {
    lat,
    lng,
    radius:
      Number.isFinite(radius) && radius >= 20
        ? Math.min(radius, 5000)
        : 250,
  };
}

/** Validasi payload lokasi dari browser. */
export function validasiKoordinat(input: unknown): LokasiTerkirim | null {
  if (!input || typeof input !== 'object') return null;

  const raw = input as Record<string, unknown>;
  const lat = Number(raw.lat);
  const lng = Number(raw.lng);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90) return null;
  if (lng < -180 || lng > 180) return null;

  const akurasiRaw = Number(raw.accuracy);
  const akurasi =
    Number.isFinite(akurasiRaw) && akurasiRaw > 0 ? akurasiRaw : undefined;

  return { lat, lng, akurasi };
}

export type HasilCekLokasi =
  | {
      ok: true;
      /** null bila geofence belum diatur (pengecekan dilewati) */
      jarak: number | null;
      akurasi: number | null;
    }
  | {
      ok: false;
      error: string;
      jarak: number | null;
      radius: number;
    };

/**
 * Cek apakah absen boleh dilakukan dari lokasi yang dikirim browser.
 * Jika admin belum mengatur lokasi kantor, pengecekan dilewati.
 */
export async function cekLokasiAbsen(
  db: SupabaseClient,
  lokasiInput: unknown
): Promise<HasilCekLokasi> {
  let kantor: LokasiKantor | null = null;

  try {
    kantor = await getLokasiKantor(db);
  } catch (error) {
    // Tabel/pengaturan belum siap jangan sampai memblokir seluruh absensi.
    // Lebih baik pengecekan dilewati daripada peserta tidak bisa absen.
    console.error(
      'Gagal membaca pengaturan lokasi kantor, pengecekan lokasi dilewati:',
      error
    );
    return { ok: true, jarak: null, akurasi: null };
  }

  if (!kantor) {
    return { ok: true, jarak: null, akurasi: null };
  }

  const lokasi = validasiKoordinat(lokasiInput);

  if (!lokasi) {
    return {
      ok: false,
      jarak: null,
      radius: kantor.radius,
      error:
        'Lokasi perangkat tidak terdeteksi. Aktifkan GPS/lokasi dan izinkan akses lokasi untuk situs ini, lalu coba lagi.',
    };
  }

  if (lokasi.akurasi && lokasi.akurasi > MAKS_AKURASI_M) {
    return {
      ok: false,
      jarak: null,
      radius: kantor.radius,
      error: `Sinyal lokasi terlalu lemah (± ${Math.round(
        lokasi.akurasi
      )} m). Pindah ke area terbuka, tunggu GPS terkunci, lalu coba lagi.`,
    };
  }

  const jarak = jarakMeter(
    { lat: lokasi.lat, lng: lokasi.lng },
    { lat: kantor.lat, lng: kantor.lng }
  );

  if (jarak > kantor.radius) {
    return {
      ok: false,
      jarak,
      radius: kantor.radius,
      error: `Absen hanya bisa dilakukan di kantor. Anda terdeteksi ± ${Math.round(
        jarak
      )} m dari titik kantor (batas ${kantor.radius} m).`,
    };
  }

  return { ok: true, jarak, akurasi: lokasi.akurasi ?? null };
}
