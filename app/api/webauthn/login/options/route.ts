import { NextResponse } from 'next/server';
import { generateAuthenticationOptions } from '@simplewebauthn/server';
import { getWebAuthnConfig, setChallengeCookie } from '@/lib/webauthn';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/webauthn/login/options
 * Opsi login usernameless: browser menampilkan passkey yang tersimpan
 * untuk domain ini tanpa perlu mengetik ID Absensi.
 */
export async function POST(request: Request) {
  try {
    const { rpID } = getWebAuthnConfig(request);

    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'required',
    });

    await setChallengeCookie({
      c: options.challenge,
      t: 'login',
      e: Date.now() + 5 * 60 * 1000,
    });

    return NextResponse.json(options);
  } catch (error: any) {
    return NextResponse.json(
      { error: error?.message || 'Gagal membuat permintaan login sidik jari.' },
      { status: 500 }
    );
  }
}
