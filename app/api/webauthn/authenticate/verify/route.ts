import { NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { createServerClient } from '@/lib/supabaseServer';
import { findSiswaByNis } from '@/lib/siswaServer';
import {
  clearChallengeCookie,
  getWebAuthnConfig,
  readChallengeCookie,
} from '@/lib/webauthn';
import { processFingerprintAttendance } from '@/lib/attendance';
import { cekLokasiAbsen, validasiKoordinat } from '@/lib/geofence';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/webauthn/authenticate/verify
 * Verifikasi sidik jari lalu catat absensi masuk/pulang.
 */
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
    if (!challenge || challenge.t !== 'authenticate') {
      return NextResponse.json(
        {
          error:
            'Sesi verifikasi sidik jari kedaluwarsa. Silakan tekan tombol absen lagi.',
        },
        { status: 400 }
      );
    }

    const db = createServerClient();
    const found = await findSiswaByNis(db, challenge.n);
    if (!found.siswa) {
      return NextResponse.json({ error: found.error }, { status: 404 });
    }

    const { data: credential, error: credError } = await db
      .from('webauthn_credentials')
      .select('*')
      .eq('siswa_id', found.siswa.id)
      .eq('credential_id', response.id)
      .maybeSingle();

    if (credError) {
      return NextResponse.json(
        { error: 'Gagal membaca data sidik jari: ' + credError.message },
        { status: 500 }
      );
    }

    if (!credential) {
      return NextResponse.json(
        {
          error:
            'Sidik jari ini tidak terdaftar untuk ID Absensi tersebut. Daftarkan ulang sidik jari.',
          needRegister: true,
        },
        { status: 400 }
      );
    }

    const { rpID, origin } = getWebAuthnConfig(request);

    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge: challenge.c,
      expectedOrigin: origin,
      expectedRPID: rpID,
      credential: {
        id: credential.credential_id,
        publicKey: Buffer.from(credential.public_key, 'base64url'),
        counter: Number(credential.counter) || 0,
        transports: credential.transports
          ? String(credential.transports).split(',').filter(Boolean)
          : undefined,
      },
      requireUserVerification: true,
    });

    if (!result.verified) {
      return NextResponse.json(
        { error: 'Sidik jari tidak cocok. Silakan coba lagi.' },
        { status: 401 }
      );
    }

    // Simpan counter terbaru untuk mencegah replay.
    await db
      .from('webauthn_credentials')
      .update({
        counter: result.authenticationInfo.newCounter,
        last_used_at: new Date().toISOString(),
      })
      .eq('id', credential.id);

    // Cek area kantor (geofence) sebelum absensi dicatat.
    const lokasiCheck = await cekLokasiAbsen(db, body?.lokasi);

    if (!lokasiCheck.ok) {
      return NextResponse.json(
        {
          error: lokasiCheck.error,
          needLocation: true,
          jarak: lokasiCheck.jarak,
          radius: lokasiCheck.radius,
        },
        { status: 403 }
      );
    }

    await clearChallengeCookie();

    const lokasiInput = validasiKoordinat(body?.lokasi);

    const attendance = await processFingerprintAttendance(
      db,
      found.siswa,
      body?.alasanPulang,
      lokasiInput
        ? {
            lat: lokasiInput.lat,
            lng: lokasiInput.lng,
            akurasi: lokasiInput.akurasi ?? null,
            jarak: lokasiCheck.jarak,
          }
        : null
    );

    return NextResponse.json({
      verified: true,
      ...attendance,
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memverifikasi sidik jari.' },
      { status: 500 }
    );
  }
}
