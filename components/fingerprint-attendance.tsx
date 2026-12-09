'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
} from '@simplewebauthn/browser';
import { webauthnErrorMessage } from '@/lib/webauthnClient';
import { BATAS_JAM_PULANG, jamSekarangWib } from '@/lib/kehadiran';

type Props = {
  nis: string;
  absenHariIni: any;
  onChanged: () => Promise<void> | void;
  onSuccess?: (message: string) => void;
};

type Feedback = { type: 'success' | 'error' | 'info'; text: string } | null;

type LokasiBrowser = { lat: number; lng: number; accuracy?: number };

/** Minta lokasi perangkat untuk pengecekan area kantor. */
function ambilLokasi(): Promise<LokasiBrowser> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Perangkat ini tidak mendukung deteksi lokasi.'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : undefined,
        }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(
            new Error(
              'Izin lokasi ditolak. Aktifkan izin lokasi untuk situs ini di pengaturan browser, lalu coba lagi.'
            )
          );
          return;
        }

        if (err.code === err.POSITION_UNAVAILABLE) {
          reject(
            new Error(
              'Lokasi tidak tersedia. Aktifkan GPS/lokasi perangkat, lalu coba lagi.'
            )
          );
          return;
        }

        reject(
          new Error(
            'Gagal mendeteksi lokasi (waktu habis). Coba lagi di area yang lebih terbuka.'
          )
        );
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 }
    );
  });
}

export default function FingerprintAttendance({
  nis,
  absenHariIni,
  onChanged,
  onSuccess,
}: Props) {
  const [supported, setSupported] = useState<boolean | null>(null);
  const [checking, setChecking] = useState(true);
  const [enrolled, setEnrolled] = useState(false);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState<'register' | 'verify' | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [showReason, setShowReason] = useState(false);
  const [alasan, setAlasan] = useState('');
  const [lokasiAktif, setLokasiAktif] = useState(false);
  const [radiusLokasi, setRadiusLokasi] = useState<number | null>(null);
  const [wajibAlasan, setWajibAlasan] = useState(false);
  const reasonRef = useRef<HTMLDivElement | null>(null);

  const sudahMasuk = !!absenHariIni?.jam_masuk;
  const sudahPulang = !!absenHariIni?.jam_pulang;
  const izinSakit =
    !!absenHariIni &&
    ['izin', 'sakit'].includes(String(absenHariIni.status_masuk));
  const jamMasuk = absenHariIni?.jam_masuk
    ? String(absenHariIni.jam_masuk).replace(/\./g, ':')
    : '';

  const mode: 'masuk' | 'pulang' | 'selesai' = !absenHariIni
    ? 'masuk'
    : sudahMasuk && !sudahPulang && !izinSakit
      ? 'pulang'
      : 'selesai';

  const refreshStatus = useCallback(async () => {
    const res = await fetch(
      `/api/webauthn/status?nis=${encodeURIComponent(nis)}`,
      { cache: 'no-store' }
    );
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      throw new Error(data.error || 'Gagal memeriksa status sidik jari.');
    }

    setEnrolled(!!data.enrolled);
    setTotal(Number(data.total) || 0);
  }, [nis]);

  useEffect(() => {
    let alive = true;
    setSupported(browserSupportsWebAuthn());
    setChecking(true);

    refreshStatus()
      .catch((error) => {
        if (alive) {
          setFeedback({ type: 'error', text: error.message });
        }
      })
      .finally(() => {
        if (alive) setChecking(false);
      });

    return () => {
      alive = false;
    };
  }, [refreshStatus]);

  useEffect(() => {
    let alive = true;

    fetch('/api/lokasi', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!alive) return;
        setLokasiAktif(!!data?.aktif);
        setRadiusLokasi(Number(data?.radius) || null);
      })
      .catch(() => {
        // Info lokasi opsional; jangan ganggu tampilan.
      });

    return () => {
      alive = false;
    };
  }, []);

  // Pastikan form alasan terlihat (di HP sering muncul di bawah layar).
  useEffect(() => {
    if (!showReason) return;

    const timer = window.setTimeout(() => {
      reasonRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'center',
      });
    }, 50);

    return () => window.clearTimeout(timer);
  }, [showReason]);

  // Aturan alasan hanya berlaku sebelum pukul 16.00 WIB.
  useEffect(() => {
    setWajibAlasan(jamSekarangWib() < BATAS_JAM_PULANG);
  }, []);

  const handleRegister = async () => {
    if (!supported || busy) return;

    setBusy('register');
    setFeedback(null);

    try {
      const optRes = await fetch('/api/webauthn/register/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nis }),
      });
      const options = await optRes.json().catch(() => ({}));

      if (!optRes.ok) {
        throw new Error(options.error || 'Gagal memulai pendaftaran sidik jari.');
      }

      const attResponse = await startRegistration({ optionsJSON: options });

      const verRes = await fetch('/api/webauthn/register/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nis, response: attResponse }),
      });
      const verData = await verRes.json().catch(() => ({}));

      if (!verRes.ok) {
        throw new Error(verData.error || 'Gagal menyimpan sidik jari.');
      }

      await refreshStatus();
      setFeedback({
        type: 'success',
        text:
          'Sidik jari berhasil didaftarkan. Sekarang Anda bisa absen dengan sidik jari.',
      });
    } catch (error: any) {
      setFeedback({
        type: 'error',
        text: webauthnErrorMessage(
          error,
          'Gagal mendaftarkan sidik jari.'
        ),
      });
    } finally {
      setBusy(null);
    }
  };

  const runVerify = async (alasanPulang?: string) => {
    if (!supported || busy) return;

    setBusy('verify');
    setFeedback(null);

    try {
      let lokasi: LokasiBrowser | null = null;

      if (lokasiAktif) {
        lokasi = await ambilLokasi();
      }

      const optRes = await fetch('/api/webauthn/authenticate/options', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nis }),
      });
      const options = await optRes.json().catch(() => ({}));

      if (optRes.status === 409) {
        setEnrolled(false);
        setFeedback({
          type: 'error',
          text:
            options.error ||
            'Belum ada sidik jari yang terdaftar di perangkat ini.',
        });
        return;
      }

      if (!optRes.ok) {
        throw new Error(options.error || 'Gagal memulai verifikasi sidik jari.');
      }

      const authResponse = await startAuthentication({ optionsJSON: options });

      const verRes = await fetch('/api/webauthn/authenticate/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nis,
          response: authResponse,
          alasanPulang: alasanPulang?.trim() || null,
          lokasi,
        }),
      });
      const verData = await verRes.json().catch(() => ({}));

      if (!verRes.ok) {
        throw new Error(verData.error || 'Verifikasi sidik jari gagal.');
      }

      if (verData.action === 'butuh_alasan') {
        setShowReason(true);
        setFeedback({
          type: 'info',
          text:
            verData.message ||
            'Absen pulang sebelum pukul 16.00 WIB wajib mencantumkan alasan.',
        });
        return;
      }

      setShowReason(false);
      setAlasan('');
      setFeedback({
        type: 'success',
        text: verData.message || 'Sidik jari terverifikasi.',
      });
      onSuccess?.(verData.message || 'Sidik jari terverifikasi.');
      await onChanged();
    } catch (error: any) {
      setFeedback({
        type: 'error',
        text: webauthnErrorMessage(error, 'Verifikasi sidik jari gagal.'),
      });
    } finally {
      setBusy(null);
    }
  };

  const handleVerifyClick = () => {
    if (mode === 'selesai') return;

    if (
      mode === 'pulang' &&
      jamSekarangWib() < BATAS_JAM_PULANG &&
      !alasan.trim()
    ) {
      setShowReason(true);
      setFeedback({
        type: 'info',
        text:
          'Anda absen pulang sebelum pukul 16.00 WIB. Tuliskan alasan terlebih dahulu.',
      });
      return;
    }

    runVerify(alasan);
  };

  if (mode === 'selesai') {
    return (
      <div className="alert alert-success" style={{ marginTop: '0.75rem' }}>
        <i className="fas fa-circle-check"></i> Absensi hari ini sudah lengkap.
        Sidik jari tidak perlu diverifikasi lagi.
      </div>
    );
  }

  return (
    <div style={{ marginTop: '0.75rem' }}>
      {feedback && (
        <div
          className={`alert ${
            feedback.type === 'success'
              ? 'alert-success'
              : feedback.type === 'error'
                ? 'alert-error'
                : ''
          }`}
          style={
            feedback.type === 'info'
              ? {
                  background: '#eff6ff',
                  color: '#1e40af',
                  border: '1px solid #bfdbfe',
                }
              : undefined
          }
        >
          <i
            className={`fas ${
              feedback.type === 'success'
                ? 'fa-circle-check'
                : feedback.type === 'error'
                  ? 'fa-circle-exclamation'
                  : 'fa-circle-info'
            }`}
          ></i>{' '}
          {feedback.text}
        </div>
      )}

      {supported === false ? (
        <div className="alert alert-error">
          <i className="fas fa-triangle-exclamation"></i> Browser/perangkat ini
          tidak mendukung verifikasi sidik jari (WebAuthn). Gunakan browser
          modern (Chrome/Edge/Safari) di perangkat yang memiliki sensor sidik
          jari.
        </div>
      ) : checking ? (
        <div className="alert" style={{ background: '#f1f5f9', color: '#475569' }}>
          <i className="fas fa-spinner fa-spin"></i> Memeriksa status sidik jari...
        </div>
      ) : !enrolled ? (
        <div
          style={{
            background: '#f8fafc',
            border: '1px dashed #cbd5e1',
            borderRadius: '14px',
            padding: '1.1rem',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: '50%',
              background: 'rgba(15, 41, 66, 0.08)',
              color: 'var(--bpn-navy, #0f2942)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto 0.65rem',
              fontSize: '1.7rem',
            }}
          >
            <i className="fa-solid fa-fingerprint"></i>
          </div>
          <h4
            style={{
              fontSize: '0.98rem',
              fontWeight: 800,
              color: 'var(--bpn-navy, #0f2942)',
              marginBottom: '0.3rem',
            }}
          >
            Daftarkan Sidik Jari
          </h4>
          <p
            style={{
              fontSize: '0.82rem',
              color: '#64748b',
              lineHeight: 1.5,
              marginBottom: '0.85rem',
            }}
          >
            Absensi kini memakai sidik jari perangkat. Daftarkan sekali di
            perangkat ini, lalu absen masuk dan pulang cukup dengan sidik jari.
          </p>
          <button
            type="button"
            className="btn btn-primary btn-full"
            onClick={handleRegister}
            disabled={busy !== null}
          >
            <i className="fa-solid fa-fingerprint"></i>{' '}
            {busy === 'register'
              ? 'Menunggu sidik jari...'
              : 'Daftarkan Sidik Jari di Perangkat Ini'}
          </button>
        </div>
      ) : (
        <div style={{ textAlign: 'center' }}>
          {mode === 'pulang' && (
            <div
              style={{
                background: '#ecfdf5',
                border: '1px solid #86efac',
                borderRadius: 12,
                padding: '0.75rem 0.9rem',
                marginBottom: '0.9rem',
                textAlign: 'left',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem',
              }}
            >
              <i
                className="fas fa-right-from-bracket"
                style={{ color: '#15803d', marginTop: '0.15rem' }}
              ></i>
              <div
                style={{
                  fontSize: '0.82rem',
                  color: '#166534',
                  lineHeight: 1.55,
                }}
              >
                <strong>
                  Sudah absen masuk{jamMasuk ? ` pukul ${jamMasuk}` : ''}.
                </strong>{' '}
                Sekarang tempelkan sidik jari untuk{' '}
                <strong>absen pulang</strong>.
                {wajibAlasan ? ' Pulang sebelum 16.00 WIB wajib mencantumkan alasan.' : ''}
              </div>
            </div>
          )}

          <button
            type="button"
            className={`fingerprint-pad ${
              busy === 'verify' ? 'is-scanning' : ''
            }`}
            onClick={handleVerifyClick}
            disabled={busy !== null}
            aria-label="Verifikasi sidik jari"
          >
            <i className="fa-solid fa-fingerprint"></i>
          </button>

          <div
            style={{
              marginTop: '0.8rem',
              fontSize: '1rem',
              fontWeight: 800,
              color: 'var(--bpn-navy, #0f2942)',
            }}
          >
            {busy === 'verify'
              ? 'Menunggu verifikasi sidik jari...'
              : mode === 'pulang'
                ? 'Tempelkan Sidik Jari untuk Absen Pulang'
                : 'Tempelkan Sidik Jari untuk Absen Masuk'}
          </div>
          <p style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '0.2rem' }}>
            Sensor sidik jari / biometrik perangkat akan terbuka otomatis.
          </p>

          {lokasiAktif && (
            <p
              style={{
                fontSize: '0.75rem',
                color: '#475569',
                marginTop: '0.35rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.35rem',
              }}
            >
              <i className="fas fa-location-dot" style={{ color: '#b45309' }}></i>
              Absen hanya bisa di area kantor
              {radiusLokasi ? ` (radius ± ${radiusLokasi} m)` : ''}. Lokasi dicek
              otomatis.
            </p>
          )}

          <button
            type="button"
            className="btn btn-outline btn-sm"
            style={{ marginTop: '0.75rem' }}
            onClick={handleRegister}
            disabled={busy !== null}
          >
            <i className="fa-solid fa-plus"></i> Daftarkan perangkat lain
            {total > 0 ? ` (${total} terdaftar)` : ''}
          </button>
        </div>
      )}

      {showReason && (
        <div
          ref={reasonRef}
          style={{
            marginTop: '1rem',
            background: '#fffbeb',
            border: '1px solid #f59e0b',
            borderRadius: '12px',
            padding: '1rem',
          }}
        >
          <h4
            style={{
              color: '#b45309',
              fontSize: '0.95rem',
              fontWeight: 700,
              marginBottom: '0.4rem',
            }}
          >
            <i className="fas fa-triangle-exclamation"></i> Konfirmasi Pulang
            Sebelum Jam 16:00
          </h4>
          <p
            style={{
              fontSize: '0.8rem',
              color: '#78350f',
              lineHeight: 1.5,
              marginBottom: '0.75rem',
            }}
          >
            Absen pulang sebelum pukul 16.00 WIB wajib mencantumkan alasan untuk
            ditinjau Admin.
          </p>
          <textarea
            rows={3}
            value={alasan}
            onChange={(e) => setAlasan(e.target.value)}
            placeholder="Tuliskan alasan izin pulang cepat di sini..."
            style={{ marginBottom: '0.75rem' }}
          />
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ flex: 1 }}
              disabled={busy !== null || !alasan.trim()}
              onClick={() => runVerify(alasan)}
            >
              <i className="fa-solid fa-fingerprint"></i>{' '}
              {busy === 'verify'
                ? 'Menunggu sidik jari...'
                : 'Lanjut Verifikasi Sidik Jari'}
            </button>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() => setShowReason(false)}
              disabled={busy !== null}
            >
              Batal
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
