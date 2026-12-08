import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const CHALLENGE_COOKIE = 'tapin_webauthn_challenge';
export const CHALLENGE_MAX_AGE = 5 * 60; // 5 menit

export type ChallengePayload = {
  /** challenge base64url dari SimpleWebAuthn */
  c: string;
  /** NIS peserta (kosong untuk login usernameless) */
  n?: string;
  /** jenis operasi */
  t: 'register' | 'authenticate' | 'login';
  /** waktu kedaluwarsa (epoch ms) */
  e: number;
};

export type WebAuthnConfig = {
  rpID: string;
  rpName: string;
  origin: string;
};

const RP_NAME = 'Tap-in ATR/BPN Subang';

function getSecret() {
  return (
    process.env.WEBAUTHN_CHALLENGE_SECRET ||
    'tap-in-development-secret-ganti-di-produksi'
  );
}

function sign(body: string) {
  return crypto
    .createHmac('sha256', getSecret())
    .update(body)
    .digest('base64url');
}

export function signChallenge(payload: ChallengePayload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function verifyChallengeToken(
  token: string | null | undefined
): ChallengePayload | null {
  if (!token) return null;

  const [body, signature] = token.split('.');
  if (!body || !signature) return null;

  const expected = Buffer.from(sign(body));
  const given = Buffer.from(signature);

  if (
    expected.length !== given.length ||
    !crypto.timingSafeEqual(expected, given)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(
      Buffer.from(body, 'base64url').toString('utf8')
    ) as ChallengePayload;

    if (!payload?.c || !payload?.t) return null;
    if (!payload.e || Date.now() > payload.e) return null;

    return payload;
  } catch {
    return null;
  }
}

/**
 * Tentukan RP ID / origin. Di produksi sebaiknya isi env:
 *   WEBAUTHN_RP_ID=domainkamu.com
 *   WEBAUTHN_ORIGIN=https://domainkamu.com
 */
export function getWebAuthnConfig(request: Request): WebAuthnConfig {
  const origin =
    process.env.WEBAUTHN_ORIGIN?.trim() || new URL(request.url).origin;
  const rpID =
    process.env.WEBAUTHN_RP_ID?.trim() || new URL(origin).hostname;

  return { rpID, rpName: RP_NAME, origin };
}

export async function setChallengeCookie(payload: ChallengePayload) {
  const jar = await cookies();
  jar.set(CHALLENGE_COOKIE, signChallenge(payload), {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: CHALLENGE_MAX_AGE,
  });
}

export async function readChallengeCookie() {
  const jar = await cookies();
  return verifyChallengeToken(jar.get(CHALLENGE_COOKIE)?.value);
}

export async function clearChallengeCookie() {
  const jar = await cookies();
  jar.set(CHALLENGE_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}
