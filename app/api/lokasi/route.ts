import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabaseServer';
import { getLokasiKantor } from '@/lib/geofence';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * GET /api/lokasi
 * Info publik: apakah absensi dibatasi area kantor, dan berapa radiusnya.
 * Koordinat kantor tidak dikirim ke browser.
 */
export async function GET() {
  try {
    const db = createServerClient();
    const lokasi = await getLokasiKantor(db);

    return NextResponse.json({
      aktif: !!lokasi,
      radius: lokasi?.radius ?? null,
    });
  } catch (error) {
    // Tabel pengaturan belum dibuat -> jangan blokir absensi.
    console.error('Gagal membaca lokasi kantor:', error);
    return NextResponse.json({ aktif: false, radius: null });
  }
}
