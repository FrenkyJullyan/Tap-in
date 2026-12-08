import { NextResponse } from 'next/server';
import { verifyAuthenticationResponse } from '@simplewebauthn/server';
import { createServerClient } from '@/lib/supabaseServer';
import {
  clearChallengeCookie,
  getWebAuthnConfig,
  readChallengeCookie,
} from '@/lib/webauthn';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/webauthn/login/verify
 * Verifikasi sidik jari untuk login, lalu kembalikan data peserta.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const response = body?.response;

    if (!response?.id) {
      return NextResponse.json(
        { error: 'Data sidik jari tidak diterima browser.' },
        { status: 400 }
      );
    }

    const challenge = await readChallengeCookie();
    if (!challenge || challenge.t !== 'login') {
      return NextResponse.json(
        {
          error:
            'Sesi login sidik jari kedaluwarsa. Silakan tekan tombol sidik jari lagi.',
        },
        { status: 400 }
      );
    }

    const db = createServerClient();

    const { data: credential, error: credError } = await db
      .from('webauthn_credentials')
      .select('*')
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
            'Sidik jari ini belum terdaftar. Masuk dengan ID Absensi terlebih dahulu, lalu daftarkan sidik jari di dalam portal.',
          needRegister: true,
        },
        { status: 401 }
      );
    }

    const { data: siswa, error: siswaError } = await db
      .from('siswa')
      .select('id, nis, nama, id_sekolah, aktif')
      .eq('id', credential.siswa_id)
      .maybeSingle();

    if (siswaError) {
      return NextResponse.json(
        { error: 'Gagal membaca data peserta: ' + siswaError.message },
        { status: 500 }
      );
    }

    if (!siswa || !siswa.aktif) {
      return NextResponse.json(
        { error: 'Peserta tidak ditemukan atau sudah nonaktif.' },
        { status: 403 }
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

    await db
      .from('webauthn_credentials')
      .update({
        counter: result.authenticationInfo.newCounter,
        last_used_at: new Date().toISOString(),
      })
      .eq('id', credential.id);

    await clearChallengeCookie();

    const { data: sekolah } = await db
      .from('sekolah')
      .select('nama')
      .eq('id', siswa.id_sekolah)
      .maybeSingle();

    return NextResponse.json({
      verified: true,
      siswa: {
        id: Number(siswa.id),
        nis: siswa.nis,
        nama: siswa.nama,
        id_sekolah: Number(siswa.id_sekolah),
        aktif: siswa.aktif,
      },
      sekolahNama: sekolah?.nama || 'Tidak diketahui',
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal memverifikasi login sidik jari.' },
      { status: 500 }
    );
  }
}
