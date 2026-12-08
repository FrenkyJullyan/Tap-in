import { NextResponse } from 'next/server';
import { createServerClient } from '@/lib/supabaseServer';
import { findSiswaByNis } from '@/lib/siswaServer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** GET /api/webauthn/status?nis=XXXX -> status pendaftaran sidik jari peserta */
export async function GET(request: Request) {
  try {
    const nis = new URL(request.url).searchParams.get('nis');
    const db = createServerClient();
    const found = await findSiswaByNis(db, nis);

    if (!found.siswa) {
      return NextResponse.json({ error: found.error }, { status: 404 });
    }

    const { data, error } = await db
      .from('webauthn_credentials')
      .select('id, device_type, created_at, last_used_at')
      .eq('siswa_id', found.siswa.id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json(
        {
          error:
            'Tabel sidik jari belum tersedia. Jalankan file supabase/fingerprint.sql di Supabase SQL Editor.',
          detail: error.message,
        },
        { status: 500 }
      );
    }

    return NextResponse.json({
      enrolled: (data || []).length > 0,
      total: (data || []).length,
      credentials: data || [],
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Terjadi kesalahan pada server.' },
      { status: 500 }
    );
  }
}
