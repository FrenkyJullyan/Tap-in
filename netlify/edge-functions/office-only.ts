/**
 * Netlify Edge Function: batasi akses hanya dari jaringan kantor.
 *
 * Kenapa Edge Function, bukan proxy.ts?
 *  - Next.js 16 menjalankan `proxy.ts` di runtime Node.js. Sampai saat ini
 *    @netlify/plugin-nextjs masih gagal mem-package middleware Node.js
 *    ("Cannot find module './chunks/[turbopack]_runtime.js'"), sehingga build
 *    Netlify bisa gagal. Edge Function Netlify berjalan terpisah dari runtime
 *    Next.js, jadi aman dipakai di Netlify.
 *
 * Cara kerja:
 *  - Aktifkan dengan env OFFICE_ONLY=true.
 *  - Isi IP publik kantor di OFFICE_ALLOWED_IPS (pisahkan dengan koma).
 *    Mendukung IP tunggal dan CIDR IPv4, mis.:
 *      OFFICE_ALLOWED_IPS=103.20.30.40,103.20.30.0/24
 *  - IP klien diambil dari `context.ip` (diisi Netlify, tidak bisa dipalsukan).
 *  - Di luar daftar: halaman diarahkan (rewrite) ke /akses yang menampilkan IP
 *    pengunjung; request /api/* ditolak dengan 403 JSON.
 */

type NetlifyContext = {
  ip: string;
};

// Global `Netlify` disediakan runtime Deno milik Netlify Edge Functions.
declare const Netlify: {
  env: {
    get(name: string): string | undefined;
  };
};

const LOOPBACK = new Set(['127.0.0.1', '::1']);

export function normalizeIp(raw: string) {
  let ip = (raw || '').trim();

  // IPv6 dalam kurung: [2001:db8::1]
  if (ip.startsWith('[') && ip.endsWith(']')) {
    ip = ip.slice(1, -1);
  }

  // IPv4 dengan port: 103.20.30.40:5678
  const withPort = ip.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d+$/);
  if (withPort) {
    ip = withPort[1];
  }

  // IPv4 yang dipetakan ke IPv6: ::ffff:103.20.30.40
  if (ip.toLowerCase().startsWith('::ffff:')) {
    ip = ip.slice(7);
  }

  return ip;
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

export function matchesRule(ip: string, rule: string) {
  const cleanRule = rule.trim();
  if (!cleanRule) return false;

  const [base, prefixRaw] = cleanRule.split('/');

  // Cocok persis (IPv4 atau IPv6)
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
    prefix === 32 ? 0xffffffff : ~((1 << (32 - prefix)) - 1) >>> 0;

  return (ipInt & mask) === (baseInt & mask);
}

function getAllowlist() {
  return (Netlify.env.get('OFFICE_ALLOWED_IPS') || '')
    .split(',')
    .map((rule) => rule.trim())
    .filter(Boolean);
}

export default async function officeOnly(
  request: Request,
  context: NetlifyContext
) {
  // Default: tidak dibatasi.
  if (Netlify.env.get('OFFICE_ONLY') !== 'true') {
    return;
  }

  const ip = normalizeIp(context.ip || '');

  // Jangan pernah mengunci akses dari localhost.
  if (!ip || LOOPBACK.has(ip.toLowerCase())) {
    return;
  }

  if (getAllowlist().some((rule) => matchesRule(ip, rule))) {
    return;
  }

  const url = new URL(request.url);

  // Endpoint API: tolak dengan JSON, jangan kirim halaman HTML.
  if (url.pathname.startsWith('/api/')) {
    return new Response(
      JSON.stringify({
        error:
          'Akses ditolak. Sistem hanya dapat dipakai dari jaringan kantor.',
      }),
      {
        status: 403,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
        },
      }
    );
  }

  // Halaman: tampilkan penjelasan beserta IP pengunjung.
  const target = new URL('/akses', url);
  target.searchParams.set('ip', ip);

  return target;
}

export const config = {
  path: '/*',
  excludedPath: [
    '/akses',
    '/_next/*',
    '/favicon.ico',
    '/*.svg',
    '/*.png',
    '/*.jpg',
    '/*.jpeg',
    '/*.gif',
    '/*.webp',
    '/*.ico',
    '/*.css',
    '/*.js',
    '/*.woff',
    '/*.woff2',
    '/*.ttf',
  ],
};
