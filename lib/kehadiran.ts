/** Jam masuk normal (WIB). Absen setelah jam ini dianggap terlambat. */
export const BATAS_JAM_MASUK = '08:00';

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
