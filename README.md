# Tap-in ATR/BPN Subang

Sistem absensi peserta magang Kantor Pertanahan Kabupaten Subang.
Dibangun dengan **Next.js 16 (App Router)**, **Supabase**, dan **verifikasi sidik jari perangkat (WebAuthn / passkey)**.

## Fitur

- Portal peserta magang (`/magang`)
  - **Login dengan sidik jari** (passkey) setelah pendaftaran.
  - Login manual dengan Nomor ID Absensi untuk pendaftaran pertama.
  - **Pendaftaran sidik jari** sekali per perangkat.
  - **Absen masuk & pulang dengan sidik jari** (sensor biometrik perangkat).
  - Pengajuan sakit/izin dengan lampiran dokumen (tetap manual).
  - Aturan pulang cepat: sebelum 16.00 WIB wajib alasan dan menunggu ACC Admin.
- Panel admin (`/admin`)
  - Data peserta, instansi, dan absensi.
  - Status sidik jari per peserta + tombol **Reset** sidik jari.
  - Verifikasi pulang cepat dan export CSV.
- Rekap laporan (`/rekap`).

## Cara Kerja Sidik Jari

Browser tidak bisa membaca sensor sidik jari secara mentah. Karena itu aplikasi memakai
**WebAuthn**: sidik jari/Face ID perangkat dipakai untuk membuka *passkey* yang
terikat ke akun peserta. Server memverifikasi tanda tangan kriptografis passkey
tersebut sebelum absensi dicatat, sehingga absensi tidak bisa dipalsukan hanya
dengan mengetik NIS.

> Catatan: WebAuthn memverifikasi **biometrik perangkat** (sidik jari / Face ID,
> bisa juga PIN perangkat sesuai pengaturan OS). Untuk pencocokan sidik jari
> terpusat dengan mesin absensi fisik, lihat bagian *Integrasi mesin absensi*.

> Penting: WebAuthn hanya berjalan pada **HTTPS** atau **localhost**. Untuk
> mencoba dari HP, deploy ke Vercel/HTTPS atau gunakan tunnel HTTPS (mis. ngrok).
> Akses lewat IP LAN (`http://192.168.x.x`) tidak akan memunculkan prompt sidik jari.

## Setup

Prasyarat: **Node.js 22+** (dibutuhkan `@simplewebauthn/server` v14).

### 1. Install dependency

```bash
npm install
```

### 2. Siapkan tabel di Supabase

Buka **Supabase Dashboard → SQL Editor**, lalu jalankan isi file:

```
supabase/fingerprint.sql
```

File ini membuat:

- tabel `webauthn_credentials` (kredensial sidik jari per peserta),
- kolom `absensi.sumber` (`manual` / `sidik_jari`),
- index dan policy RLS yang dibutuhkan.

### 3. Atur environment

Buat/ubah `.env.local`:

```env
NEXT_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=sb_publishable_xxx

# Opsional tapi disarankan untuk produksi:
SUPABASE_SERVICE_ROLE_KEY=sb_secret_xxx
WEBAUTHN_RP_ID=localhost
WEBAUTHN_ORIGIN=http://localhost:3000
WEBAUTHN_CHALLENGE_SECRET=ganti-dengan-string-acak-panjang
```

- `WEBAUTHN_RP_ID` = domain tanpa `https://` (mis. `tap-in.vercel.app`).
- `WEBAUTHN_ORIGIN` = origin lengkap (mis. `https://tap-in.vercel.app`).
- Di localhost, `WEBAUTHN_RP_ID=localhost` dan `WEBAUTHN_ORIGIN=http://localhost:3000`.
- Generate secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

Jika `SUPABASE_SERVICE_ROLE_KEY` tidak diisi, aplikasi memakai anon key dan
mengandalkan policy RLS dari file SQL. Untuk produksi, isi service role key.

### 4. Jalankan

```bash
npm run dev
```

Buka `http://localhost:3000`.

## Alur Pemakaian

1. Admin mendaftarkan peserta di `/admin` (tab Registrasi). Peserta mendapat ID Absensi.
2. Peserta membuka `/magang`. Untuk pertama kali, masukkan ID Absensi.
3. Peserta menekan **Daftarkan Sidik Jari di Perangkat Ini**, lalu memindai sidik jari.
4. Berikutnya peserta bisa langsung **Masuk dengan Sidik Jari** dari layar login.
5. Untuk absen, peserta menekan tombol sidik jari → sensor perangkat terbuka → absensi tercatat.
6. Admin dapat memantau status sidik jari dan mereset pendaftaran di tab Peserta.

Pendaftaran sidik jari terikat ke perangkat yang dipakai saat mendaftar. Jika peserta
berganti perangkat, lakukan **Daftarkan perangkat lain** (bisa lebih dari satu perangkat).
Jika perangkat hilang, admin dapat menekan **Reset**.

## Struktur Kode

```
app/
  api/webauthn/
    status/route.ts                 # cek status sidik jari peserta
    register/options/route.ts       # opsi pendaftaran (challenge)
    register/verify/route.ts        # verifikasi & simpan kredensial
    authenticate/options/route.ts   # opsi verifikasi absen
    authenticate/verify/route.ts    # verifikasi + catat absensi
  magang/page.tsx                   # portal peserta (absensi sidik jari)
  admin/page.tsx                    # panel admin + status/reset sidik jari
components/
  fingerprint-attendance.tsx        # UI daftar & scan sidik jari
lib/
  webauthn.ts                       # konfigurasi RP, cookie challenge, HMAC
  attendance.ts                     # logika masuk/pulang (WIB)
  siswaServer.ts                    # pencarian peserta by NIS
  supabaseServer.ts                 # Supabase client server-side
supabase/
  fingerprint.sql                   # migrasi tabel sidik jari
```

## Integrasi Mesin Absensi Fisik

Jika nanti tersedia mesin sidik jari (mis. ZKTeco), alur WebAuthn ini bisa dilengkapi
dengan endpoint penerima data mesin:

1. Daftarkan sidik jari peserta di mesin dan simpan `fingerprint_id`/PIN mesin.
2. Buat bridge lokal di PC kantor (`node-zklib`) atau aktifkan mode ADMS pada mesin.
3. Bridge mengirim `POST` ke route API baru, misalnya
   `POST /api/absensi/sidik-jari` berisi `{ fingerprint_id, waktu }`.
4. Route memetakan `fingerprint_id` ke `siswa` dan memanggil logika
   `processFingerprintAttendance()` di `lib/attendance.ts`.

Dengan pemisahan ini, logika absensi tetap sama; hanya sumber verifikasinya yang
berubah dari WebAuthn ke mesin fisik.

## Build

```bash
npm run build
npm run start
```
