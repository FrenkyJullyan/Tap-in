import { NextResponse } from 'next/server';
import { generateRegistrationOptions } from '@simplewebauthn/server';
import { createServerClient } from '@/lib/supabaseServer';
import { findSiswaByNis } from '@/lib/siswaServer';
import { getWebAuthnConfig, setChallengeCookie } from '@/lib/webauthn';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/webauthn/register/options -> opsi pendaftaran sidik jari */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const db = createServerClient();
    const found = await findSiswaByNis(db, body?.nis);

    if (!found.siswa) {
      return NextResponse.json({ error: found.error }, { status: 404 });
    }

    const siswa = found.siswa;
    const { rpID, rpName } = getWebAuthnConfig(request);

    const { data: existing, error } = await db
      .from('webauthn_credentials')
      .select('credential_id, transports')
      .eq('siswa_id', siswa.id);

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

    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userID: new TextEncoder().encode(String(siswa.id)),
      userName: siswa.nis,
      userDisplayName: siswa.nama,
      attestationType: 'none',
      excludeCredentials: (existing || []).map((c: any) => ({
        id: c.credential_id,
        transports: c.transports
          ? String(c.transports).split(',').filter(Boolean)
          : undefined,
      })),
      authenticatorSelection: {
        residentKey: 'required',
        userVerification: 'required',
      },
    });

    await setChallengeCookie({
      c: options.challenge,
      n: siswa.nis,
      t: 'register',
      e: Date.now() + 5 * 60 * 1000,
    });

    return NextResponse.json(options);
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal membuat opsi pendaftaran sidik jari.' },
      { status: 500 }
    );
  }
}
