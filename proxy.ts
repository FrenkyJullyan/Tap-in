import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

/**
 * Pembatasan akses "hanya dari kantor".
 *
 * Cara kerja:
 *  - Aktifkan dengan env OFFICE_ONLY=true.
 *  - Isi IP publik kantor di OFFICE_ALLOWED_IPS (pisahkan koma).
 *  - Mendukung IP tunggal dan CIDR IPv4, mis:
 *      OFFICE_ALLOWED_IPS=103.20.30.40,103.20.30.0/24
 *
 * Saat request dari luar daftar, pengguna diarahkan ke halaman /akses
 * yang menampilkan IP publik mereka supaya bisa dikirim ke admin.
 */

const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function normalizeIp(value: string) {
  const ip = value.trim();

  // IPv4 dengan port: 103.20.30.40:5678
  if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(ip)) {
    return ip.split(':')[0];
  }

  // IPv6 dalam kurung: [2001:db8::1]
  if (ip.startsWith('[') && ip.endsWith(']')) {
    return ip.slice(1, -1);
  }

  return ip;
}

function getClientIp(request: NextRequest) {
  const headers = request.headers;

  // Urutan header yang dipercaya. Platform hosting menimpanya dengan IP asli.
  const candidates = [
    headers.get('cf-connecting-ip'), // Cloudflare
    headers.get('x-real-ip'), // Vercel / Nginx
    headers.get('x-nf-client-connection-ip'), // Netlify
    headers.get('x-vercel-forwarded-for'), // Vercel
    headers.get('x-forwarded-for')?.split(',')[0], // fallback
  ];

  for (const candidate of candidates) {
    if (candidate && candidate.trim()) {
      return normalizeIp(candidate);
    }
  }

  return '';
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;

  let result = 0;
  for (const part of parts) {
    const value = Number(part);
    if (!Number.isInteger(value) || value < 0 || value > 255) return null;
    result = result * 256 + value;
  }

  return result >>> 0;
}

function matchesRule(ip: string, rule: string) {
  const cleanRule = rule.trim();
  if (!cleanRule) return false;
  if (cleanRule === '*') return true;

  const [base, prefixRaw] = cleanRule.split('/');

  // Exact match (IPv4 atau IPv6)
  if (prefixRaw === undefined) {
    return ip.toLowerCase() === normalizeIp(base).toLowerCase();
  }

  // CIDR IPv4
  const prefix = Number(prefixRaw);
  const ipInt = ipv4ToInt(ip);
  const baseInt = ipv4ToInt(normalizeIp(base));

  if (
    ipInt === null ||
    baseInt === null ||
    !Number.isInteger(prefix) ||
    prefix < 0 ||
    prefix > 32
  ) {
    return false;
  }

  if (prefix === 0) return true;

  const mask =
    prefix === 32 ? 0xffffffff : (~((1 << (32 - prefix)) - 1) >>> 0);

  return (ipInt & mask) === (baseInt & mask);
}

function getAllowlist() {
  return (process.env.OFFICE_ALLOWED_IPS || '')
    .split(',')
    .map((rule) => rule.trim())
    .filter(Boolean);
}

export function proxy(request: NextRequest) {
  // Default: tidak dibatasi (aman untuk development).
  if (process.env.OFFICE_ONLY !== 'true') {
    return NextResponse.next();
  }

  const ip = getClientIp(request);
  const isLocalDev = process.env.NODE_ENV !== 'production';

  // Izinkan localhost saat development supaya mudah testing.
  if (isLocalDev && LOOPBACK.has(ip)) {
    return NextResponse.next();
  }

  const allowed = getAllowlist().some((rule) => matchesRule(ip, rule));

  if (allowed) {
    return NextResponse.next();
  }

  // Halaman penjelasan harus tetap bisa dibuka.
  if (request.nextUrl.pathname === '/akses') {
    return NextResponse.next();
  }

  // Endpoint API: tolak dengan JSON, jangan kirim halaman HTML.
  if (request.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json(
      {
        error:
          'Akses ditolak. Sistem hanya dapat dipakai dari jaringan kantor.',
      },
      { status: 403 }
    );
  }

  const url = request.nextUrl.clone();
  url.pathname = '/akses';
  url.search = '';
  url.searchParams.set('ip', ip || 'tidak diketahui');

  return NextResponse.rewrite(url);
}

export const config = {
  matcher: [
    // Lindungi semua halaman + API, kecuali aset statis.
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|css|js|woff|woff2|ttf)$).*)',
  ],
};
