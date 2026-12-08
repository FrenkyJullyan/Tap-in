# Tap-in ATR/BPN Subang

Sistem absensi peserta magang Kantor Pertanahan Kabupaten Subang.
Dibangun dengan **Next.js 16 (App Router)**, **Supabase**, dan **verifikasi sidik jari perangkat (WebAuthn / passkey)**.

## Fitur

- Portal peserta magang (`/magang`)
  - **Login dengan sidik jari** (passkey) setelah pendaftaran.
  - Login manual dengan Nomor ID Absensi untuk pendaftaran pertama.
  - **Pendaftaran sidik jari** sekali per perangkat.
  - **Absen masuk & pulang dengan sidik jari** (sensor biometrik perangkat).
  - **Absen dibatasi area kantor (GPS)** — lokasi dicek otomatis, tanpa langkah tambahan.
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

# Batasi akses hanya dari jaringan kantor (lihat bagian di bawah):
OFFICE_ONLY=false
OFFICE_ALLOWED_IPS=103.20.30.40,103.20.30.0/24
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
    authenticate/verify/route.ts    # verifikasi + cek lokasi + catat absensi
  api/lokasi/route.ts               # info publik status geofence
  magang/page.tsx                   # portal peserta (absensi sidik jari)
  admin/page.tsx                    # panel admin + status sidik jari + lokasi kantor
  akses/page.tsx                    # halaman "Akses Dibatasi" (luar kantor)
components/
  fingerprint-attendance.tsx        # UI daftar & scan sidik jari + cek lokasi
netlify/
  edge-functions/office-only.ts     # pembatas akses berbasis IP kantor
lib/
  geofence.ts                       # cek jarak ke titik kantor (Haversine)
  webauthn.ts                       # konfigurasi RP, cookie challenge, HMAC
  attendance.ts                     # logika masuk/pulang (WIB)
  siswaServer.ts                    # pencarian peserta by NIS
  supabaseServer.ts                 # Supabase client server-side
supabase/
  fingerprint.sql                   # migrasi tabel sidik jari
  lokasi-kantor.sql                 # migrasi lokasi kantor (geofence)
```

## Pembatasan Lokasi Absensi (GPS / Geofence)

Absensi bisa dibatasi agar **hanya sah dilakukan di area kantor**, tanpa perlu
mengatur IP atau jaringan. Peserta cukup menekan tombol sidik jari seperti biasa;
lokasi dicek otomatis di belakang layar.

### Setup

1. Jalankan `supabase/lokasi-kantor.sql` di Supabase SQL Editor (membuat tabel
   `pengaturan` + kolom lokasi di `absensi`).
2. Login ke `/admin` → tab **Lokasi Kantor**.
3. Dari HP/laptop yang berada **di kantor**, tekan **Gunakan Lokasi Perangkat Ini**,
   lalu **Simpan Lokasi** (radius default 250 m).
4. Selesai. Absen di luar radius akan ditolak dengan pesan jaraknya.

### Perilaku

| Kondisi | Hasil |
| --- | --- |
| Admin belum mengatur lokasi | Pengecekan dilewati (semua bisa absen) |
| Peserta di dalam radius | Absen lanjut normal |
| Peserta di luar radius | Ditolak + info jarak (mis. "± 1.240 m dari titik kantor") |
| GPS mati / izin lokasi ditolak | Absen ditolak + panduan mengaktifkan lokasi |
| Akurasi GPS sangat buruk (> 500 m) | Ditolak, diminta menunggu GPS terkunci |
| Lokasi & jarak absen | Disimpan dan tampil di kolom **Lokasi** pada Data Absensi |

### Catatan penting

- Browser hanya mengizinkan lokasi pada **HTTPS** atau `localhost` (Netlify sudah HTTPS).
- Izin lokasi muncul sekali; setelah diizinkan, pengecekan berjalan otomatis.
- Di dalam gedung, akurasi GPS HP biasanya 10–50 m. Radius 150–300 m aman.
- Fake GPS / mock location masih bisa mengakali pengecekan ini. Karena itu
  `lokasi_jarak_m` dan `lokasi_akurasi_m` ikut disimpan supaya admin bisa meninjau
  keanehan (mis. akurasi 5 m padahal di dalam gedung).
- Fitur ini **tidak mengunci seluruh situs**, hanya mengesahkan absensi. Untuk
  mengunci seluruh akses situs, gunakan bagian *Batasan Akses Jaringan Kantor*.

## Batasan Akses Jaringan Kantor

Aplikasi bisa dibatasi agar **hanya dapat dibuka dari jaringan kantor** menggunakan
pemeriksaan **IP publik**. Implementasinya ada di `netlify/edge-functions/office-only.ts`
(Netlify Edge Function).

> Kenapa bukan `middleware.ts` / `proxy.ts`? Next.js 16 menjalankan keduanya di
> runtime Node.js, dan sampai sekarang `@netlify/plugin-nextjs` masih punya bug
> packaging untuk middleware Node.js. Edge Function Netlify berjalan di luar
> runtime Next.js, jadi aman untuk build Netlify.

### Cara mengaktifkan

Set environment variable di hosting:

```env
OFFICE_ONLY=true
OFFICE_ALLOWED_IPS=103.20.30.40
```

- `OFFICE_ONLY=true` → pembatasan aktif. Kalau tidak diisi / `false`, semua bisa akses.
- `OFFICE_ALLOWED_IPS` → daftar IP publik kantor, pisahkan dengan koma.
  Mendukung IP tunggal dan CIDR IPv4, misalnya:
  `OFFICE_ALLOWED_IPS=103.20.30.40,103.20.30.0/24`
- Tambahkan `127.0.0.1` bila perlu menguji dari server itu sendiri.

### Cara mengetahui IP publik kantor

1. Set `OFFICE_ONLY=true` dengan `OFFICE_ALLOWED_IPS` kosong, lalu deploy.
2. Dari Wi-Fi kantor, buka domain aplikasi. Akan muncul halaman **Akses Dibatasi**
   yang menampilkan **IP publik kantor** Anda.
3. Salin IP tersebut ke `OFFICE_ALLOWED_IPS`, simpan, lalu **redeploy**.
4. Pastikan juga IP cadangan (mis. link internet backup kantor) ikut didaftarkan.

### Perilaku

| Kondisi | Hasil |
| --- | --- |
| IP diizinkan | Aplikasi normal |
| IP di luar daftar | Dialihkan ke `/akses` (menampilkan IP pengguna) |
| `/akses` | Selalu bisa dibuka, termasuk dari luar kantor |
| Aset statis (`_next/static`, gambar, CSS) | Tidak diperiksa |
| Development (`next dev`) | Tidak diperiksa (Edge Function tidak jalan) |
| `npx netlify dev` | Diperiksa (Edge Function jalan) |

### Catatan penting

- IP klien diambil dari `context.ip` milik Netlify Edge Functions, jadi tidak bisa
  dipalsukan lewat header `X-Forwarded-For`.
- Di Netlify, pastikan environment variable `OFFICE_ONLY` dan `OFFICE_ALLOWED_IPS`
  tersedia untuk **semua scope** (atau minimal scope **Functions**), karena Edge
  Function membacanya saat runtime.
- Untuk mencoba secara lokal, jalankan `npx netlify dev` (bukan `npm run dev`),
  karena `next dev` tidak menjalankan Edge Function.
- Semua perangkat di Wi-Fi kantor biasanya berbagi **satu IP publik**, jadi cukup
  daftarkan IP kantor saja — tidak perlu IP tiap laptop/HP.
- Peserta yang memakai **data seluler** atau **VPN pribadi** akan dianggap di luar
  kantor dan tidak bisa absen. Arahkan mereka ke Wi-Fi kantor.
- Ini bukan pengamanan mutlak: IP bisa berubah (ISP dinamis) dan bisa disalahgunakan
  lewat VPN. Untuk keamanan lebih kuat, gabungkan dengan login admin dan HTTPS.
- WebAuthn/sidik jari tetap mewajibkan **HTTPS** atau `localhost`, meskipun diakses
  dari jaringan kantor. Jadi gunakan domain HTTPS, bukan `http://192.168.x.x`.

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
