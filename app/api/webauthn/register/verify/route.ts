import { NextResponse } from 'next/server';
import { verifyRegistrationResponse } from '@simplewebauthn/server';
import { createServerClient } from '@/lib/supabaseServer';
import { findSiswaByNis } from '@/lib/siswaServer';
import {
  clearChallengeCookie,
  getWebAuthnConfig,
  readChallengeCookie,
} from '@/lib/webauthn';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/webauthn/register/verify -> simpan kredensial sidik jari */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const response = body?.response;

    if (!response) {
      return NextResponse.json(
        { error: 'Data sidik jari tidak diterima browser.' },
        { status: 400 }
      );
    }

    const challenge = await readChallengeCookie();
    if (!challenge || challenge.t !== 'register') {
      return NextResponse.json(
        {
          error:
            'Sesi pendaftaran sidik jari kedaluwarsa. Silakan ulangi pendaftaran.',
        },
        { status: 400 }
      );
    }

    const db = createServerClient();
    const found = await findSiswaByNis(db, challenge.n);
    if (!found.siswa) {
      return NextResponse.json({ error: found.error }, { status: 404 });
    }

    const { rpID, origin } = getWebAuthnConfig(request);

    const result = await verifyRegistrationResponse({
      response,
      expectedChallenge: challenge.c,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    });

    if (!result.verified || !result.registrationInfo) {
      return NextResponse.json(
        { error: 'Verifikasi sidik jari gagal. Silakan coba lagi.' },
        { status: 400 }
      );
    }

    const info = result.registrationInfo;
    const credential = info.credential;

    const { error: saveError } = await db
      .from('webauthn_credentials')
      .upsert(
        {
          siswa_id: found.siswa.id,
          credential_id: credential.id,
          public_key: Buffer.from(credential.publicKey).toString('base64url'),
          counter: credential.counter ?? 0,
          transports: credential.transports?.join(',') || null,
          device_type: info.credentialDeviceType ?? null,
          backed_up: !!info.credentialBackedUp,
          last_used_at: new Date().toISOString(),
        },
        { onConflict: 'credential_id' }
      );

    if (saveError) {
      return NextResponse.json(
        {
          error:
            'Sidik jari terverifikasi, tetapi gagal disimpan: ' +
            saveError.message,
        },
        { status: 500 }
      );
    }

    await clearChallengeCookie();

    return NextResponse.json({
      verified: true,
      message: 'Sidik jari berhasil didaftarkan pada perangkat ini.',
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memverifikasi pendaftaran sidik jari.' },
      { status: 500 }
    );
  }
}
