import { NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { createServerClient } from '@/lib/supabaseServer';
import { findSiswaByNis } from '@/lib/siswaServer';
import { getWebAuthnConfig, setChallengeCookie } from '@/lib/webauthn';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/webauthn/authenticate/options -> opsi verifikasi sidik jari */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const db = createServerClient();
    const found = await findSiswaByNis(db, body?.nis);

    if (!found.siswa) {
      return NextResponse.json({ error: found.error }, { status: 404 });
    }

    const { data: credentials, error } = await db
      .from('webauthn_credentials')
      .select('credential_id, transports')
      .eq('siswa_id', found.siswa.id);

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

    if (!credentials || credentials.length === 0) {
      return NextResponse.json(
        {
          error:
            'Belum ada sidik jari yang terdaftar. Daftarkan sidik jari terlebih dahulu di perangkat ini.',
          needRegister: true,
        },
        { status: 409 }
      );
    }

    const { rpID } = getWebAuthnConfig(request);

    const options = await generateAuthenticationOptions({
      rpID,
      allowCredentials: credentials.map((c: any) => ({
        id: c.credential_id,
        transports: c.transports
          ? String(c.transports).split(',').filter(Boolean)
          : undefined,
      })),
      userVerification: 'required',
    });

    await setChallengeCookie({
      c: options.challenge,
      n: found.siswa.nis,
      t: 'authenticate',
      e: Date.now() + 5 * 60 * 1000,
    });

    return NextResponse.json(options);
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal membuat permintaan verifikasi sidik jari.' },
      { status: 500 }
    );
  }
}
