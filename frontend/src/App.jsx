// ============================================================================
// MediCore Frontend — Ana Uygulama Kabuğu (Auth Gate + 6 Ekran + RBAC)
// Sorumlu: Oğuz Han Uyar (@theOguz16 - 242802016) | Issue #9
// ============================================================================
import React, { useEffect, useState } from 'react';
import {
  Activity,
  CalendarDays,
  Database,
  Eye,
  Gauge,
  LayoutDashboard,
  LogOut,
  Shield,
  Users,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './api';
import AuthScreen from './components/AuthScreen';
import DashboardPage from './pages/DashboardPage';
import AppointmentsPage from './pages/AppointmentsPage';
import PatientsSecurityPage from './pages/PatientsSecurityPage';
import ViewsAuditPage from './pages/ViewsAuditPage';
import PerformancePage from './pages/PerformancePage';
import ArchitectureLabsPage from './pages/ArchitectureLabsPage';

const TOKEN_STORAGE_KEY = 'medicore_auth_token';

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

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [role, setRole] = useState('rol_analist');
  const [health, setHealth] = useState(null);
  const [healthErr, setHealthErr] = useState('');

  const [authUser, setAuthUser] = useState(null);
  const [sessionToken, setSessionToken] = useState(null);
  const [authChecking, setAuthChecking] = useState(true);

  // Açılışta mevcut oturum token'ını doğrula; yoksa Giriş Yap / Kayıt Ol ekranı açılır
  useEffect(() => {
    const saved = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!saved) {
      setAuthChecking(false);
      return;
    }
    setAuthToken(saved);
    apiRequest('/auth/me')
      .then((res) => {
        setSessionToken(saved);
        setAuthUser(res.user);
        setRole(res.user.pg_rolu);
      })
      .catch(() => {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
        setAuthToken(null);
        setSessionToken(null);
        setAuthUser(null);
      })
      .finally(() => setAuthChecking(false));
  }, []);

  useEffect(() => {
    if (!authUser) return;
    apiRequest('/health')
      .then((res) => {
        setHealth(res);
        setHealthErr('');
      })
      .catch((err) => setHealthErr(err.message));
  }, [authUser]);

  const handleAuthenticated = (user, token) => {
    if (token) {
      localStorage.setItem(TOKEN_STORAGE_KEY, token);
      setAuthToken(token);
      setSessionToken(token);
    }
    setAuthUser(user);
    setRole(user.pg_rolu);
    setPage('dashboard');
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setAuthToken(null);
    setSessionToken(null);
    setAuthUser(null);
    setRole('rol_analist');
  };

  const handleAdminRolePreview = (nextRole) => {
    setRole(nextRole);
    // Admin başka bir rolü canlı demo olarak önizlerken X-DB-Role başlığının geçerli
    // olması için Bearer token geçici durdurulur; Admin'e dönünce token geri takılır.
    if (nextRole === authUser?.pg_rolu && sessionToken) {
      setAuthToken(sessionToken);
    } else {
      setAuthToken(null);
    }
  };

  if (authChecking) {
    return (
      <div className="auth-page">
        <div className="auth-card" style={{ textAlign: 'center', color: '#64748b' }}>
          Oturum kontrol ediliyor...
        </div>
      </div>
    );
  }

  if (!authUser) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === page);
  const currentRoleLabel = ROLES.find((r) => r.id === role)?.label || role;
  const isAdminAccount = authUser.pg_rolu === 'rol_hastane_admin';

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
            {isAdminAccount ? (
              <div className="role-switcher">
                <label htmlFor="role-select">
                  <Shield size={15} color="#0d9488" /> PG Rolü:
                </label>
                <select
                  id="role-select"
                  value={role}
                  onChange={(e) => handleAdminRolePreview(e.target.value)}
                >
                  {ROLES.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div className="role-switcher" title="Aktif veritabanı rolünüz">
                <Shield size={15} color="#0d9488" />
                <span style={{ fontSize: 13, fontWeight: 600 }}>{currentRoleLabel}</span>
              </div>
            )}

            <button
              className="btn btn-outline btn-sm"
              onClick={handleLogout}
              title="Oturumu kapat ve giriş ekranına dön"
            >
              <LogOut size={14} /> {authUser.ad_soyad}
              {authUser.doktor_id ? ` (Dr #${authUser.doktor_id})` : ''} · Çıkış
            </button>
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
    </div>
  );
}
