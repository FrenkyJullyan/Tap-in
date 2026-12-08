/** Pesan error WebAuthn yang ramah untuk pengguna. */
export function webauthnErrorMessage(error: any, fallback: string) {
  const name = error?.name || '';

  if (name === 'NotAllowedError') {
    return 'Verifikasi dibatalkan atau waktu habis. Silakan coba lagi.';
  }
  if (name === 'InvalidStateError') {
    return 'Perangkat ini sudah terdaftar. Gunakan tombol sidik jari untuk masuk/absen.';
  }
  if (name === 'NotSupportedError') {
    return 'Perangkat/browser ini belum mendukung verifikasi sidik jari.';
  }
  if (name === 'SecurityError') {
    return 'Sidik jari hanya bisa dipakai lewat HTTPS atau localhost.';
  }

  return error?.message || fallback;
}
