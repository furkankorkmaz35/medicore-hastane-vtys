// ============================================================================
// MediCore Frontend — Giriş Yap / Kayıt Ol Açılış Ekranı (pgcrypto + PostgreSQL)
// ============================================================================
import React, { useState } from 'react';
import { Activity, KeyRound, ShieldCheck, UserPlus, Sparkles } from 'lucide-react';
import { apiRequest } from '../api';

const REGISTER_ROLES = [
  { id: 'rol_sekreter', label: 'Poliklinik Sekreteri (Randevu · Maskeli TC)' },
  { id: 'rol_doktor', label: 'Doktor (Klinik · RLS Dr #1)' },
  { id: 'rol_analist', label: 'Veri Analisti (Salt Okunur Raporlar)' },
];

const QUICK_ACCOUNTS = [
  { email: 'admin@medicore.com', label: 'Admin' },
  { email: 'doktor@medicore.com', label: 'Doktor' },
  { email: 'sekreter@medicore.com', label: 'Sekreter' },
  { email: 'analist@medicore.com', label: 'Analist' },
];

export default function AuthScreen({ onAuthenticated }) {
  const [mode, setMode] = useState('login'); // 'login' | 'register'
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Giriş formu
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Kayıt formu
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regRole, setRegRole] = useState('rol_sekreter');

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/auth/login', {
        method: 'POST',
        body: { email: loginEmail, password: loginPassword },
      });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await apiRequest('/auth/register', {
        method: 'POST',
        body: {
          ad_soyad: regName,
          email: regEmail,
          password: regPassword,
          pg_rolu: regRole,
        },
      });
      onAuthenticated(res.user, res.token);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const fillDemoAccount = (email) => {
    setMode('login');
    setError('');
    setLoginEmail(email);
    setLoginPassword('medicore123');
  };

  return (
    <div className="auth-page">
      <div className="auth-card">
        <div className="auth-brand">
          <div className="brand-icon" style={{ width: 46, height: 46 }}>
            <Activity size={25} />
          </div>
          <div>
            <h1>MediCore</h1>
            <span>Hastane Yönetim &amp; Randevu Sistemi · PostgreSQL 18</span>
          </div>
        </div>

        <div className="auth-tabs">
          <button
            type="button"
            className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setError('');
            }}
          >
            <KeyRound size={15} /> Giriş Yap
          </button>
          <button
            type="button"
            className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register');
              setError('');
            }}
          >
            <UserPlus size={15} /> Kayıt Ol
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {mode === 'login' ? (
          <>
            <form onSubmit={handleLogin} className="auth-form">
              <div className="field">
                <label>E-posta Adresi</label>
                <input
                  type="email"
                  placeholder="ornek@medicore.com"
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>

              <div className="field">
                <label>Şifre</label>
                <input
                  type="password"
                  placeholder="••••••••"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary auth-submit" disabled={loading}>
                <KeyRound size={16} /> {loading ? 'Doğrulanıyor...' : 'Giriş Yap'}
              </button>
            </form>

            <div className="auth-demo-box">
              <div className="auth-demo-head">
                <ShieldCheck size={16} color="#0d9488" />
                <strong>Demo Admin Bilgileri</strong>
              </div>
              <div className="auth-demo-creds">
                <div>
                  <span>E-posta:</span> <code className="mono">admin@medicore.com</code>
                </div>
                <div>
                  <span>Şifre:</span> <code className="mono">medicore123</code>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                style={{ width: '100%', justifyContent: 'center', marginTop: 10 }}
                onClick={() => fillDemoAccount('admin@medicore.com')}
              >
                <Sparkles size={14} /> Demo Admin Bilgilerini Doldur
              </button>

              <div className="auth-quick-row">
                <span>Diğer demo roller:</span>
                <div className="auth-quick-chips">
                  {QUICK_ACCOUNTS.filter((a) => a.email !== 'admin@medicore.com').map((acc) => (
                    <button
                      type="button"
                      key={acc.email}
                      className="tab-chip"
                      onClick={() => fillDemoAccount(acc.email)}
                    >
                      {acc.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </>
        ) : (
          <form onSubmit={handleRegister} className="auth-form">
            <div className="field">
              <label>Ad Soyad</label>
              <input
                type="text"
                placeholder="Örn. Furkan Korkmaz"
                value={regName}
                onChange={(e) => setRegName(e.target.value)}
                minLength={2}
                required
                autoFocus
              />
            </div>

            <div className="field">
              <label>E-posta Adresi</label>
              <input
                type="email"
                placeholder="ad.soyad@medicore.com"
                value={regEmail}
                onChange={(e) => setRegEmail(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label>Şifre (En az 6 karakter)</label>
              <input
                type="password"
                placeholder="En az 6 karakter"
                value={regPassword}
                onChange={(e) => setRegPassword(e.target.value)}
                minLength={6}
                required
              />
            </div>

            <div className="field">
              <label>PostgreSQL Rolü (RBAC)</label>
              <select value={regRole} onChange={(e) => setRegRole(e.target.value)}>
                {REGISTER_ROLES.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>

            <p className="auth-hint">
              Hesabınız <code className="mono">pgcrypto</code> bcrypt hash ile doğrudan PostgreSQL{' '}
              <code className="mono">kullanicilar</code> tablosuna kaydedilir.
            </p>

            <button type="submit" className="btn btn-primary auth-submit" disabled={loading}>
              <UserPlus size={16} /> {loading ? 'Kaydediliyor...' : 'Hesap Oluştur ve Giriş Yap'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
