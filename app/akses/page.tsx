import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Akses Dibatasi | Tap-in ATR/BPN',
  description: 'Sistem Tap-in hanya dapat diakses dari jaringan kantor.',
};

export default async function AksesDibatasiPage({
  searchParams,
}: {
  searchParams: Promise<{ ip?: string }>;
}) {
  const { ip } = await searchParams;
  const detectedIp = (ip || '').trim() || 'Tidak terdeteksi';

  return (
    <div
      style={{
        minHeight: '100vh',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        background:
          'linear-gradient(rgba(15, 23, 42, 0.88), rgba(15, 23, 42, 0.95)), url("/kantor-bpn.jpg") center/cover no-repeat, #0f172a',
      }}
    >
      <div
        className="animated-fade-in"
        style={{
          width: '100%',
          maxWidth: '440px',
          background: '#ffffff',
          borderRadius: '20px',
          padding: '2rem',
          textAlign: 'center',
          boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.3)',
        }}
      >
        <img
          src="/logo-bpn.jpg"
          alt="Logo ATR/BPN"
          style={{ width: 58, height: 58, objectFit: 'contain', margin: '0 auto 0.75rem' }}
        />

        <div
          style={{
            width: '64px',
            height: '64px',
            borderRadius: '50%',
            background: '#fee2e2',
            color: '#b91c1c',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 1rem',
            fontSize: '1.6rem',
          }}
        >
          <i className="fa-solid fa-location-dot"></i>
        </div>

        <h1
          style={{
            fontSize: '1.35rem',
            fontWeight: 800,
            color: 'var(--bpn-navy, #0f2942)',
            marginBottom: '0.4rem',
          }}
        >
          Akses Dibatasi
        </h1>

        <p
          style={{
            fontSize: '0.9rem',
            color: '#64748b',
            lineHeight: 1.6,
            marginBottom: '1.25rem',
          }}
        >
          Sistem <strong>Tap-in ATR/BPN</strong> hanya dapat diakses dari
          jaringan kantor. Perangkat Anda terdeteksi berada di luar jaringan
          yang diizinkan.
        </p>

        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '12px',
            padding: '0.9rem 1rem',
            marginBottom: '1.25rem',
            textAlign: 'left',
          }}
        >
          <div
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              color: '#94a3b8',
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              marginBottom: '0.25rem',
            }}
          >
            IP publik Anda
          </div>
          <code
            style={{
              display: 'block',
              fontSize: '1.05rem',
              fontWeight: 800,
              color: 'var(--bpn-navy, #0f2942)',
              wordBreak: 'break-all',
              userSelect: 'all',
            }}
          >
            {detectedIp}
          </code>
        </div>

        <div
          style={{
            textAlign: 'left',
            fontSize: '0.82rem',
            color: '#475569',
            lineHeight: 1.65,
            marginBottom: '1.25rem',
          }}
        >
          <p style={{ fontWeight: 800, marginBottom: '0.4rem' }}>
            Jika Anda sedang di kantor:
          </p>
          <ol style={{ paddingLeft: '1.1rem', margin: 0 }}>
            <li>Pastikan terhubung ke <strong>Wi-Fi kantor</strong>, bukan data seluler/hotspot pribadi.</li>
            <li>Matikan VPN atau aplikasi proxy pribadi.</li>
            <li>Kirim IP di atas ke admin untuk didaftarkan.</li>
          </ol>
        </div>

        <div
          style={{
            padding: '0.75rem 0.9rem',
            background: '#fffbeb',
            border: '1px solid #fcd34d',
            borderRadius: '10px',
            fontSize: '0.76rem',
            color: '#92400e',
            textAlign: 'left',
            lineHeight: 1.55,
          }}
        >
          <i className="fas fa-circle-info"></i> Admin dapat menambahkan IP
          tersebut ke variabel <code>OFFICE_ALLOWED_IPS</code> di pengaturan
          hosting.
        </div>
      </div>
    </div>
  );
}
