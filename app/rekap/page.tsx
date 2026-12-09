'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import Sidebar from '@/components/sidebar';
import { supabase } from '@/lib/supabase';
import { hitungKeterlambatan, tanggalSekarangWib } from '@/lib/kehadiran';

type AbsensiRow = {
  id: number;
  siswa_id: number;
  sekolah_id: number | null;
  tanggal: string;
  jam_masuk: string | null;
  jam_pulang: string | null;
  status_masuk: string;
  status_pulang: string | null;
  status_pulang_cepat: string | null;
  alasan_pulang_cepat: string | null;
  keterangan: string | null;
  sumber: string | null;
  lokasi_jarak_m: number | null;
};

type SiswaRow = {
  id: number;
  nis: string;
  nama: string;
  id_sekolah: number;
};

type SekolahRow = { id: number; nama: string };

type BarisRekap = AbsensiRow & {
  nama: string;
  nis: string;
  sekolahNama: string;
};

const capitalize = (s?: string | null) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1) : '-';

const fmtJam = (j?: string | null) => (j ? j.replace(/\./g, ':') : '-');

const fmtTanggal = (t?: string | null) => {
  if (!t) return '-';
  return new Date(t + 'T00:00:00+07:00').toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  });
};

const badgePulang = (a: BarisRekap) => {
  if (['izin', 'sakit'].includes(a.status_masuk)) {
    return <span className="badge" style={{ background: '#e2e8f0', color: '#475569' }}>Tidak Berlaku</span>;
  }
  if (a.status_pulang_cepat === 'pending') {
    return <span className="badge badge-warning">Menunggu ACC</span>;
  }
  if (a.status_pulang_cepat === 'approved') {
    return <span className="badge badge-success">Pulang Cepat (Disetujui)</span>;
  }
  if (a.status_pulang_cepat === 'rejected') {
    return <span className="badge badge-danger">Pulang Cepat (Ditolak)</span>;
  }
  if (!a.jam_pulang) {
    return <span className="badge" style={{ background: '#e2e8f0', color: '#475569' }}>Belum Pulang</span>;
  }
  return <span className="badge badge-success">Normal</span>;
};

const downloadCSV = (filename: string, headers: string[], rows: (string | number)[][]) => {
  const esc = (v: string | number) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const csv =
    '\uFEFF' +
    [headers, ...rows].map((r) => r.map(esc).join(';')).join('\n');
  const url = URL.createObjectURL(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};

export default function RekapLaporan() {
  const [authChecked, setAuthChecked] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  const [dataAbsensi, setDataAbsensi] = useState<AbsensiRow[]>([]);
  const [siswaList, setSiswaList] = useState<SiswaRow[]>([]);
  const [sekolahList, setSekolahList] = useState<SekolahRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState('');
  const [semuaTanggal, setSemuaTanggal] = useState(false);

  // Tanggal default diisi setelah mount agar tidak beda antara server & browser.
  useEffect(() => {
    setSelectedDate(tanggalSekarangWib());
  }, []);

  // Halaman ini menampilkan data pribadi seluruh peserta, jadi ikut sesi admin.
  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setIsAdmin(!!data.session);
      setAuthChecked(true);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setIsAdmin(!!session);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!isAdmin) return;

    let mounted = true;
    setLoading(true);
    setErrorMsg('');

    Promise.all([
      supabase
        .from('absensi')
        .select('*')
        .order('tanggal', { ascending: false })
        .order('jam_masuk', { ascending: false })
        .range(0, 4999),
      supabase.from('siswa').select('id, nis, nama, id_sekolah'),
      supabase.from('sekolah').select('id, nama'),
    ])
      .then(([abs, sis, sek]) => {
        if (!mounted) return;

        const err = abs.error || sis.error || sek.error;
        if (err) {
          setErrorMsg('Gagal memuat data: ' + err.message);
          return;
        }

        setDataAbsensi((abs.data || []) as AbsensiRow[]);
        setSiswaList((sis.data || []) as SiswaRow[]);
        setSekolahList((sek.data || []) as SekolahRow[]);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [isAdmin]);

  const siswaMap = useMemo(
    () => Object.fromEntries(siswaList.map((s) => [s.id, s])),
    [siswaList]
  );
  const sekolahMap = useMemo(
    () => Object.fromEntries(sekolahList.map((s) => [s.id, s])),
    [sekolahList]
  );

  const barisRekap = useMemo<BarisRekap[]>(() => {
    return dataAbsensi.map((a) => {
      const siswa = siswaMap[a.siswa_id];
      const idSekolah = siswa?.id_sekolah ?? a.sekolah_id;

      return {
        ...a,
        nama: siswa?.nama || '-',
        nis: siswa?.nis || '-',
        sekolahNama: idSekolah ? sekolahMap[idSekolah]?.nama || '-' : '-',
      };
    });
  }, [dataAbsensi, siswaMap, sekolahMap]);

  const filteredData = useMemo(() => {
    let result = barisRekap;

    if (!semuaTanggal && selectedDate) {
      result = result.filter((item) => item.tanggal === selectedDate);
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      result = result.filter(
        (item) =>
          item.nama.toLowerCase().includes(q) ||
          item.nis.toLowerCase().includes(q) ||
          item.sekolahNama.toLowerCase().includes(q)
      );
    }

    return result;
  }, [barisRekap, searchQuery, selectedDate, semuaTanggal]);

  const handleExportCSV = () => {
    if (filteredData.length === 0) {
      alert('Tidak ada data untuk diekspor!');
      return;
    }

    downloadCSV(
      `Rekap_Absensi_Magang_${semuaTanggal ? 'Semua' : selectedDate || 'Semua'}.csv`,
      [
        'Tanggal',
        'Nama Peserta',
        'ID Absen',
        'Instansi',
        'Jam Masuk',
        'Keterlambatan',
        'Jam Pulang',
        'Kehadiran',
        'Status Pulang',
        'Alasan Pulang Cepat',
        'Jarak ke Kantor (m)',
        'Sumber Absen',
        'Keterangan',
      ],
      filteredData.map((item) => [
        item.tanggal,
        item.nama,
        item.nis,
        item.sekolahNama,
        fmtJam(item.jam_masuk),
        item.status_masuk === 'hadir'
          ? hitungKeterlambatan(item.jam_masuk).label
          : '-',
        fmtJam(item.jam_pulang),
        capitalize(item.status_masuk),
        item.status_pulang_cepat || (item.jam_pulang ? 'Normal' : 'Belum Pulang'),
        item.alasan_pulang_cepat || '-',
        item.lokasi_jarak_m != null ? Math.round(item.lokasi_jarak_m) : '-',
        item.sumber === 'sidik_jari' ? 'Sidik Jari' : 'Manual',
        item.keterangan || '-',
      ])
    );
  };

  if (!authChecked) {
    return (
      <div className="app-container">
        <Sidebar />
        <main className="main-content">
          <div className="content-body" style={{ textAlign: 'center', padding: '3rem' }}>
            <i className="fa-solid fa-spinner fa-spin fa-2x" style={{ color: 'var(--bpn-navy)' }}></i>
            <p style={{ marginTop: '0.75rem', color: 'var(--slate-500)' }}>Memeriksa sesi admin...</p>
          </div>
        </main>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="app-container">
        <Sidebar />
        <main className="main-content">
          <div className="content-body">
            <div className="card" style={{ maxWidth: 460, margin: '4rem auto', textAlign: 'center' }}>
              <div style={{ fontSize: '2rem', color: 'var(--bpn-navy)', marginBottom: '0.5rem' }}>
                <i className="fa-solid fa-lock"></i>
              </div>
              <h2 style={{ color: 'var(--bpn-navy)', marginBottom: '0.35rem' }}>Khusus Admin</h2>
              <p style={{ color: 'var(--slate-500)', fontSize: '0.88rem', marginBottom: '1rem' }}>
                Halaman rekap berisi data pribadi peserta. Masuk dulu melalui panel admin.
              </p>
              <Link href="/admin" className="btn btn-primary btn-full">
                <i className="fa-solid fa-user-shield"></i> Masuk Panel Admin
              </Link>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="app-container">
      <Sidebar />
      <main className="main-content">
        <div className="content-body animated-fade-in">
          {/* Header Banner */}
          <div className="card" style={{ background: 'linear-gradient(135deg, var(--bpn-navy), var(--bpn-navy-dark))', color: 'white', marginBottom: '1.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
              <div>
                <span className="badge" style={{ background: 'rgba(234, 179, 8, 0.2)', color: 'var(--bpn-gold)', marginBottom: '0.5rem', display: 'inline-block' }}>
                  <i className="fa-solid fa-file-excel"></i> Laporan & Rekapitulasi
                </span>
                <h1 style={{ fontSize: '1.65rem', fontWeight: '800', color: '#fff', marginBottom: '0.35rem' }}>
                  Rekap Kehadiran Peserta Magang
                </h1>
                <p style={{ color: 'var(--slate-200)', fontSize: '0.92rem', maxWidth: '600px' }}>
                  Pantau kehadiran harian, keterlambatan, lokasi absen, dan unduh laporan siap Excel.
                </p>
              </div>
              <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
                <Link href="/admin" className="btn btn-outline" style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', borderColor: 'rgba(255,255,255,0.35)' }}>
                  <i className="fa-solid fa-arrow-left"></i> Panel Admin
                </Link>
                <button onClick={handleExportCSV} className="btn btn-success">
                  <i className="fa-solid fa-download"></i> Ekspor CSV
                </button>
              </div>
            </div>
          </div>

          {errorMsg && (
            <div className="alert alert-error">
              <i className="fas fa-exclamation-circle"></i> {errorMsg}
            </div>
          )}

          {/* Filter & Pencarian */}
          <div className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Filter Tanggal</label>
                <input
                  type="date"
                  value={selectedDate}
                  disabled={semuaTanggal}
                  onChange={(e) => setSelectedDate(e.target.value)}
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.4rem', fontSize: '0.8rem', fontWeight: 500 }}>
                  <input
                    type="checkbox"
                    checked={semuaTanggal}
                    onChange={(e) => setSemuaTanggal(e.target.checked)}
                    style={{ width: 'auto' }}
                  />
                  Tampilkan semua tanggal
                </label>
              </div>
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Cari Nama, ID Absen, atau Instansi</label>
                <input
                  type="text"
                  placeholder="Ketik nama / ID / instansi..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
            </div>
          </div>

          {/* Tabel Data Rekap */}
          <div className="card">
            <div className="card-header">
              <h3>
                <i className="fa-solid fa-table" style={{ color: 'var(--bpn-navy)' }}></i> Data Absensi ({filteredData.length} Data)
              </h3>
            </div>

            {loading ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--slate-500)' }}>
                <i className="fa-solid fa-spinner fa-spin fa-2x" style={{ marginBottom: '0.75rem', color: 'var(--bpn-navy)' }}></i>
                <p>Memuat data rekapitulasi...</p>
              </div>
            ) : filteredData.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--slate-500)' }}>
                <i className="fa-solid fa-folder-open fa-2x" style={{ marginBottom: '0.75rem' }}></i>
                <p>Tidak ada data absensi ditemukan untuk filter tersebut.</p>
              </div>
            ) : (
              <div className="table-wrapper">
                <table>
                  <thead>
                    <tr>
                      <th>Tanggal</th>
                      <th>Peserta</th>
                      <th>ID Absen</th>
                      <th>Instansi</th>
                      <th>Masuk</th>
                      <th>Keterlambatan</th>
                      <th>Pulang</th>
                      <th>Kehadiran</th>
                      <th>Status Pulang</th>
                      <th>Lokasi</th>
                      <th>Keterangan</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredData.map((item) => {
                      const keterlambatan = hitungKeterlambatan(item.jam_masuk);

                      return (
                        <tr key={item.id}>
                          <td style={{ whiteSpace: 'nowrap' }}>{fmtTanggal(item.tanggal)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}><strong>{item.nama}</strong></td>
                          <td style={{ whiteSpace: 'nowrap' }}><code>{item.nis}</code></td>
                          <td>{item.sekolahNama}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            <span className="badge badge-success">{fmtJam(item.jam_masuk)}</span>
                            {item.sumber === 'sidik_jari' && (
                              <i className="fas fa-fingerprint" title="Absen dengan sidik jari" style={{ color: '#0f766e', marginLeft: '0.35rem' }}></i>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {item.status_masuk === 'hadir' && item.jam_masuk ? (
                              <span className={`badge ${keterlambatan.terlambat ? 'badge-danger' : 'badge-success'}`}>
                                {keterlambatan.label}
                              </span>
                            ) : (
                              <span style={{ color: 'var(--slate-400)' }}>-</span>
                            )}
                          </td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {item.jam_pulang ? (
                              <span className="badge badge-warning">{fmtJam(item.jam_pulang)}</span>
                            ) : (
                              <span style={{ color: 'var(--slate-400)', fontStyle: 'italic', fontSize: '0.82rem' }}>Belum Pulang</span>
                            )}
                          </td>
                          <td>{capitalize(item.status_masuk)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>{badgePulang(item)}</td>
                          <td style={{ whiteSpace: 'nowrap' }}>
                            {item.lokasi_jarak_m != null ? (
                              <span className="badge badge-success">
                                <i className="fas fa-location-dot"></i> {Math.round(item.lokasi_jarak_m)} m
                              </span>
                            ) : (
                              <span style={{ color: 'var(--slate-400)' }}>-</span>
                            )}
                          </td>
                          <td style={{ fontSize: '0.85rem', color: 'var(--slate-600)', maxWidth: 240, whiteSpace: 'normal' }}>
                            {item.alasan_pulang_cepat || item.keterangan || '-'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
