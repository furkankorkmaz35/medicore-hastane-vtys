// ============================================================================
// MediCore Frontend — Ana Uygulama Kabuğu (6 Ekran + Rol Seçici + pgcrypto Giriş)
// Sorumlu: Oğuz Han Uyar (@theOguz16 - 242802016) | Issue #9
// ============================================================================
import React, { useEffect, useState } from 'react';
import {
  Activity,
  CalendarDays,
  Database,
  Eye,
  Gauge,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Shield,
  Users,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './api';
import DashboardPage from './pages/DashboardPage';
import AppointmentsPage from './pages/AppointmentsPage';
import PatientsSecurityPage from './pages/PatientsSecurityPage';
import ViewsAuditPage from './pages/ViewsAuditPage';
import PerformancePage from './pages/PerformancePage';
import ArchitectureLabsPage from './pages/ArchitectureLabsPage';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Genel Bakış', desc: 'KPI, Bölüm Gelirleri (CSV), Materialized View ve Stok İkmali', icon: LayoutDashboard },
  { id: 'appointments', label: 'Randevu & Muayene', desc: 'UDF Müsaitlik, Atomik Stored Procedure ve Faturalama', icon: CalendarDays },
  { id: 'patients', label: 'Hastalar & Güvenlik', desc: 'RBAC Rolleri, KVKK Maskeleme, RLS ve Constraint Testi', icon: Users },
  { id: 'architecture', label: 'Mimari & JSONB Tahlil', desc: 'Canlı PostgreSQL Sistem Kataloğu ve Yarı Yapısal JSONB Laboratuvar', icon: Database },
  { id: 'views', label: 'View & Denetim', desc: '7 View + 1 Materialized View ve Audit Trigger Logları', icon: Eye },
  { id: 'performance', label: 'Performans Lab', desc: '51.648 Satırda Canlı EXPLAIN (ANALYZE, BUFFERS)', icon: Gauge },
];

const ROLES = [
  { id: 'rol_hastane_admin', label: 'Admin (Tam Yetki · Maskesiz)' },
  { id: 'rol_doktor', label: 'Doktor (RLS Dr #1 · Maskeli TC)' },
  { id: 'rol_sekreter', label: 'Sekreter (Randevu · Muayene Kapalı)' },
  { id: 'rol_analist', label: 'Analist (Salt Okunur Raporlar)' },
];

const DEMO_ACCOUNTS = [
  { email: 'admin@medicore.com', label: 'Admin' },
  { email: 'doktor@medicore.com', label: 'Doktor' },
  { email: 'sekreter@medicore.com', label: 'Sekreter' },
  { email: 'analist@medicore.com', label: 'Analist' },
];

export default function App() {
  // page: sol menüden seçilen aktif ekran | role: üst menüden seçilen PostgreSQL RBAC rolü
  // role değiştiğinde tüm alt sayfalar (useEffect([role])) yeni rolle veriyi yeniden çeker.
  const [page, setPage] = useState('dashboard');
  const [role, setRole] = useState('rol_hastane_admin');
  const [health, setHealth] = useState(null);
  const [healthErr, setHealthErr] = useState('');

  const [authUser, setAuthUser] = useState(null);
  const [showLogin, setShowLogin] = useState(false);
  const [loginEmail, setLoginEmail] = useState('admin@medicore.com');
  const [loginPassword, setLoginPassword] = useState('medicore123');
  const [loginErr, setLoginErr] = useState('');

  useEffect(() => {
    apiRequest('/health')
      .then((res) => {
        setHealth(res);
        setHealthErr('');
      })
      .catch((err) => setHealthErr(err.message));
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginErr('');
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email: loginEmail, password: loginPassword },
      });
      setAuthToken(res.token || null);
      setAuthUser(res.user);
      setRole(res.user.pg_rolu);
      setShowLogin(false);
    } catch (err) {
      setLoginErr(err.message);
    }
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === page);

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Activity size={22} />
          </div>
          <div>
            <h1>MediCore</h1>
            <span>PostgreSQL 18 VTYS</span>
          </div>
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={`nav-btn ${page === item.id ? 'active' : ''}`}
                onClick={() => setPage(item.id)}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <strong>MCBÜ HFTTF · VTYS</strong>
          <div>DB: {health?.database || 'medicore_db'}</div>
          <div style={{ marginTop: 4 }}>
            Durum:{' '}
            <span style={{ color: health ? '#34d399' : '#f87171', fontWeight: 600 }}>
              {health ? 'Bağlı (12 Tablo)' : 'Bağlantı Bekleniyor'}
            </span>
          </div>
        </div>
      </aside>

      <div className="main-area">
        <header className="topbar">
          <div className="topbar-title">
            <h2>{currentNav?.label}</h2>
            <p>{currentNav?.desc}</p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div className="role-switcher">
              <label htmlFor="role-select">
                <Shield size={15} color="#0d9488" /> PG Rolü:
              </label>
              <select
                id="role-select"
                value={role}
                onChange={(e) => {
                  setAuthToken(null);
                  setRole(e.target.value);
                  setAuthUser(null);
                }}
              >
                {ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            {authUser ? (
              <button
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setAuthToken(null);
                  setAuthUser(null);
                }}
                title="Oturumu kapat"
              >
                <LogOut size={14} /> {authUser.ad_soyad.split(' ')[0]}
                {authUser.doktor_id ? ` (Dr #${authUser.doktor_id})` : ''}
              </button>
            ) : (
              <button className="btn btn-primary btn-sm" onClick={() => setShowLogin(true)}>
                <KeyRound size={14} /> Giriş Yap (pgcrypto)
              </button>
            )}
          </div>
        </header>

        <main className="content">
          {healthErr && (
            <div className="alert alert-error">
              Backend / PostgreSQL bağlantısı kurulamadı: {healthErr}.
            </div>
          )}

          {page === 'dashboard' && <DashboardPage role={role} health={health} />}
          {page === 'appointments' && <AppointmentsPage role={role} />}
          {page === 'patients' && <PatientsSecurityPage role={role} />}
          {page === 'architecture' && <ArchitectureLabsPage role={role} />}
          {page === 'views' && <ViewsAuditPage role={role} />}
          {page === 'performance' && <PerformancePage role={role} />}
        </main>
      </div>

      {showLogin && (
        <div className="modal-backdrop" onClick={() => setShowLogin(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
              <KeyRound size={18} color="#0d9488" /> PostgreSQL `pgcrypto` Kullanıcı Girişi
            </h3>
            <p style={{ fontSize: 13, color: '#64748b' }}>
              Parolalar veritabanında bcrypt (<code className="mono">crypt()</code>) ile hashli saklanır ve <code className="mono">fn_kullanici_dogrula()</code> ile doğrulanır.
            </p>
            <div className="tab-strip">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  type="button"
                  key={acc.email}
                  className={`tab-chip ${loginEmail === acc.email ? 'active' : ''}`}
                  onClick={() => {
                    setLoginEmail(acc.email);
                    setLoginPassword('medicore123');
                  }}
                >
                  {acc.label}
                </button>
              ))}
            </div>
            {loginErr && <div className="alert alert-error">{loginErr}</div>}
            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="field">
                <label>E-posta</label>
                <input type="email" value={loginEmail} onChange={(e) => setLoginEmail(e.target.value)} required />
              </div>
              <div className="field">
                <label>Parola (Demo: medicore123)</label>
                <input type="password" value={loginPassword} onChange={(e) => setLoginPassword(e.target.value)} required />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                <button type="button" className="btn btn-outline" onClick={() => setShowLogin(false)}>Kapat</button>
                <button type="submit" className="btn btn-primary">Giriş Yap</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
