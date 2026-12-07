import React, { useEffect, useState } from 'react';
import {
  Activity,
  CalendarDays,
  Eye,
  Gauge,
  LayoutDashboard,
  Shield,
  Users,
} from 'lucide-react';
import { apiRequest } from './api';
import DashboardPage from './pages/DashboardPage';
import AppointmentsPage from './pages/AppointmentsPage';
import PatientsSecurityPage from './pages/PatientsSecurityPage';
import ViewsAuditPage from './pages/ViewsAuditPage';
import PerformancePage from './pages/PerformancePage';

const NAV_ITEMS = [
  { id: 'dashboard', label: 'Genel Bakış', desc: 'KPI, Bölüm Gelirleri, Materialized View ve Kritik Stoklar', icon: LayoutDashboard },
  { id: 'appointments', label: 'Randevu & Muayene', desc: 'UDF Müsaitlik, 3 Atomik Stored Procedure ve Faturalama', icon: CalendarDays },
  { id: 'patients', label: 'Hastalar & Güvenlik', desc: 'RBAC Rolleri, KVKK Maskeleme, RLS ve Constraint Testi', icon: Users },
  { id: 'views', label: 'View & Denetim', desc: '6 View + 1 Materialized View ve Audit Trigger Logları', icon: Eye },
  { id: 'performance', label: 'Performans Lab', desc: '51.600+ Satırda Canlı EXPLAIN (ANALYZE, BUFFERS)', icon: Gauge },
];

const ROLES = [
  { id: 'rol_hastane_admin', label: 'Admin (Tam Yetki · Maskesiz)' },
  { id: 'rol_doktor', label: 'Doktor (Klinik · Maskeli TC)' },
  { id: 'rol_sekreter', label: 'Sekreter (Randevu · Muayene Kapalı)' },
  { id: 'rol_analist', label: 'Analist (Salt Okunur Raporlar)' },
];

export default function App() {
  const [page, setPage] = useState('dashboard');
  const [role, setRole] = useState('rol_hastane_admin');
  const [health, setHealth] = useState(null);
  const [healthErr, setHealthErr] = useState('');

  useEffect(() => {
    apiRequest('/health')
      .then((res) => {
        setHealth(res);
        setHealthErr('');
      })
      .catch((err) => setHealthErr(err.message));
  }, []);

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
            <span>PostgreSQL VTYS Projesi</span>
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
              {health ? 'Bağlı' : 'Bağlantı Bekleniyor'}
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

          <div className="role-switcher">
            <label htmlFor="role-select">
              <Shield size={15} color="#0d9488" /> Aktif PG Rolü:
            </label>
            <select id="role-select" value={role} onChange={(e) => setRole(e.target.value)}>
              {ROLES.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </header>

        <main className="content">
          {healthErr && (
            <div className="alert alert-error">
              Backend / PostgreSQL bağlantısı kurulamadı: {healthErr}. Lütfen <code className="mono">backend/.env</code> dosyasını ve API sunucusunu kontrol edin.
            </div>
          )}

          {page === 'dashboard' && <DashboardPage role={role} health={health} />}
          {page === 'appointments' && <AppointmentsPage role={role} />}
          {page === 'patients' && <PatientsSecurityPage role={role} />}
          {page === 'views' && <ViewsAuditPage role={role} />}
          {page === 'performance' && <PerformancePage role={role} />}
        </main>
      </div>
    </div>
  );
}
