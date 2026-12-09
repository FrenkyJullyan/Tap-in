/** Jam masuk normal (WIB). Absen setelah jam ini dianggap terlambat. */
export const BATAS_JAM_MASUK = '08:00';

/** Batas jam pulang normal (WIB). Sebelum jam ini wajib mencantumkan alasan. */
export const BATAS_JAM_PULANG = 16;

const ZONA_WIB = 'Asia/Jakarta';

export type WaktuWib = {
  /** tanggal WIB, format YYYY-MM-DD */
  tanggal: string;
  /** jam WIB, format HH:MM:SS */
  jam: string;
  /** jam WIB (0-23) */
  hour: number;
};

/**
 * Waktu sekarang menurut WIB.
 * Tidak bergantung pada timezone perangkat atau server, sehingga jam absen
 * tetap benar walau HP peserta diset ke zona waktu lain.
 */
export function sekarangWib(): WaktuWib {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: ZONA_WIB,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date());

  const ambil = (tipe: string) =>
    parts.find((p) => p.type === tipe)?.value ?? '00';

  return {
    tanggal: `${ambil('year')}-${ambil('month')}-${ambil('day')}`,
    jam: `${ambil('hour')}:${ambil('minute')}:${ambil('second')}`,
    hour: Number(ambil('hour')),
  };
}

/** Jam WIB sekarang (0-23). */
export function jamSekarangWib() {
  return sekarangWib().hour;
}

/** Tanggal WIB hari ini (YYYY-MM-DD). */
export function tanggalSekarangWib() {
  return sekarangWib().tanggal;
}

/** Tanggal WIB dengan offset hari, mis. -6 untuk tujuh hari terakhir. */
export function tanggalWibOffset(offsetHari: number) {
  const { tanggal } = sekarangWib();
  const dasar = new Date(`${tanggal}T12:00:00+07:00`);
  dasar.setUTCDate(dasar.getUTCDate() + offsetHari);
  return dasar.toISOString().slice(0, 10);
}

export type Keterlambatan = {
  /** true bila jam masuk melewati batas */
  terlambat: boolean;
  /** selisih menit (0 bila tepat waktu / tidak ada data) */
  menit: number;
  /** label siap tampil */
  label: string;
};

/** Ubah "HH:MM" atau "HH:MM:SS" (atau "HH.MM") menjadi menit sejak 00:00. */
export function jamKeMenit(jam?: string | null): number | null {
  if (!jam) return null;

  const [h, m] = jam.replace(/\./g, ':').split(':');
  const jamAngka = Number(h);
  const menitAngka = Number(m);

  if (!Number.isInteger(jamAngka) || !Number.isInteger(menitAngka)) return null;
  if (jamAngka < 0 || jamAngka > 23) return null;
  if (menitAngka < 0 || menitAngka > 59) return null;

  return jamAngka * 60 + menitAngka;
}

/**
 * Hitung keterlambatan dari jam masuk.
 * Pembulatan per menit: 08:00:59 masih dianggap tepat waktu.
 */
export function hitungKeterlambatan(
  jamMasuk?: string | null,
  batas: string = BATAS_JAM_MASUK
): Keterlambatan {
  const masuk = jamKeMenit(jamMasuk);
  const batasMenit = jamKeMenit(batas) ?? 8 * 60;

  if (masuk === null) {
    return { terlambat: false, menit: 0, label: '-' };
  }

  const selisih = masuk - batasMenit;

  if (selisih <= 0) {
    return { terlambat: false, menit: 0, label: 'Tepat waktu' };
  }

  return {
    terlambat: true,
    menit: selisih,
    label: `Terlambat ${selisih} menit`,
  };
}
