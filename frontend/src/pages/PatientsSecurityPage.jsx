// ============================================================================
// MediCore Frontend — Hastalar, KVKK Maskeleme, RBAC Probe & Constraint Testi
// Ön Yüz: Oğuz Han Uyar (@theOguz16 - 242802016) | RBAC/RLS: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012)
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Lock, Search, ShieldAlert, ShieldCheck, UserPlus } from 'lucide-react';
import { apiRequest } from '../api';

export default function PatientsSecurityPage({ role }) {
  const [patients, setPatients] = useState([]);
  const [metaInfo, setMetaInfo] = useState({ masked: true, source: '' });
  const [search, setSearch] = useState('');
  const [probes, setProbes] = useState([]);
  const [feedback, setFeedback] = useState(null);

  const [newPatient, setNewPatient] = useState({
    tc_kimlik_no: '45891234568',
    ad: 'Deniz',
    soyad: 'Korkmaz',
    dogum_tarihi: '1999-05-14',
    cinsiyet: 'E',
    kan_grubu: 'A+',
    telefon: '05329876543',
    email: 'deniz.korkmaz@ornek.com',
    sigorta_turu: 'SGK',
  });

  const loadPatients = (q = search) => {
    apiRequest(`/patients?search=${encodeURIComponent(q)}&limit=20`, { role })
      .then((res) => {
        setPatients(res.rows || []);
        setMetaInfo({ masked: res.masked, source: res.source });
      })
      .catch((err) => setFeedback({ type: 'error', text: err.message }));
  };

  const loadProbes = () => {
    apiRequest('/security/probe', { role })
      .then((res) => setProbes(res.results || []))
      .catch(() => setProbes([]));
  };

  useEffect(() => {
    setFeedback(null);
    loadPatients(search);
    loadProbes();
  }, [role]);

  const handleCreatePatient = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiRequest('/patients', {
        method: 'POST',
        role,
        body: newPatient,
      });
      setFeedback({ type: 'success', text: `${res.message} (Hasta ID: #${res.patient?.hasta_id || res.hasta_id})` });
      loadPatients('');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: `PostgreSQL Reddi [${err.pgCode || err.status}${err.constraint ? ' · ' + err.constraint : ''}]: ${err.message}`,
      });
    }
  };

  const triggerConstraintDemo = () => {
    setNewPatient((p) => ({ ...p, tc_kimlik_no: '12345' }));
    setFeedback({
      type: 'info',
      text: 'TC Kimlik alanına geçersiz "12345" yerleştirildi. "Hasta Kaydet" butonuna basarak CHECK (chk_hastalar_tc_format) kısıtının PostgreSQL tarafından nasıl engellendiğini test edebilirsiniz.',
    });
  };

  return (
    <div>
      {feedback && (
        <div className={`alert ${feedback.type === 'success' ? 'alert-success' : feedback.type === 'info' ? 'alert-info' : 'alert-error'}`}>
          {feedback.text}
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <div>
            <h3><Lock size={18} /> Canlı PostgreSQL Yetkilendirme (RBAC) &amp; Maskeleme Testi</h3>
            <p className="card-subtitle">
              Üst bardan rol değiştirdiğinizde her sorgu gerçek <code className="mono">SET LOCAL ROLE {role}</code> ile test edilir.
            </p>
          </div>
          <span className={`badge ${metaInfo.masked ? 'badge-amber' : 'badge-green'}`}>
            {metaInfo.masked ? 'Veri Maskeleme AKTİF' : 'Admin (Maskesiz Erişim)'}
          </span>
        </div>

        <div className="probe-grid">
          {probes.map((p) => (
            <div key={p.id} className={`probe-card ${p.allowed ? 'allowed' : 'denied'}`}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <strong style={{ fontSize: 13.5 }}>{p.title}</strong>
                {p.allowed ? (
                  <span className="badge badge-green"><ShieldCheck size={13} /> İZİN VERİLDİ</span>
                ) : (
                  <span className="badge badge-red"><ShieldAlert size={13} /> ENGELLENDİ</span>
                )}
              </div>
              <pre className="probe-sql">{p.sql}</pre>
              {p.allowed ? (
                <div style={{ fontSize: 12, color: '#065f46' }}>
                  Örnek çıktı: <code className="mono">{p.sample?.[0] ? JSON.stringify(p.sample[0]) : 'Boş sonuç'}</code>
                </div>
              ) : (
                <div style={{ fontSize: 12, color: '#991b1b' }}>
                  <strong>PG {p.pgCode}:</strong> {p.error}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3>Hasta Kayıtları — {metaInfo.source}</h3>
            <p className="card-subtitle">
              GIN Trigram (<code className="mono">pg_trgm</code>) indeksi ile 10.000 hasta içinde anlık <code className="mono">ILIKE</code> araması.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input
              placeholder="Ad, soyad veya TC ara..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadPatients(e.target.value)}
              style={{ padding: '7px 11px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 13 }}
            />
            <button className="btn btn-primary btn-sm" onClick={() => loadPatients(search)}>
              <Search size={14} /> Ara
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>TC Kimlik No</th>
                <th>Ad Soyad</th>
                <th>Yaş / Kan</th>
                <th>Telefon</th>
                <th>E-posta</th>
                <th>Sigorta</th>
              </tr>
            </thead>
            <tbody>
              {patients.map((h) => (
                <tr key={h.hasta_id}>
                  <td className="mono">#{h.hasta_id}</td>
                  <td><span className={`mono badge ${metaInfo.masked ? 'badge-amber' : 'badge-teal'}`}>{h.tc_gosterim}</span></td>
                  <td><strong>{h.ad_soyad}</strong></td>
                  <td>{h.yas} yaş · {h.kan_grubu}</td>
                  <td className="mono">{h.telefon_gosterim}</td>
                  <td className="mono" style={{ fontSize: 12 }}>{h.email_gosterim}</td>
                  <td><span className="badge badge-slate">{h.sigorta_turu}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3><UserPlus size={18} /> Yeni Hasta Ekleme &amp; Constraint Doğrulama</h3>
            <p className="card-subtitle">
              Admin ve Sekreter ekleyebilir; Doktor ve Analist rolleri <code className="mono">42501 permission denied</code> alır.
            </p>
          </div>
          <button type="button" className="btn btn-outline btn-sm" onClick={triggerConstraintDemo}>
            Hatalı TC ile CHECK Kısıtı Test Et
          </button>
        </div>

        <form onSubmit={handleCreatePatient}>
          <div className="form-grid">
            <div className="field">
              <label>TC Kimlik No (11 hane)</label>
              <input value={newPatient.tc_kimlik_no} onChange={(e) => setNewPatient({ ...newPatient, tc_kimlik_no: e.target.value })} required />
            </div>
            <div className="field">
              <label>Ad</label>
              <input value={newPatient.ad} onChange={(e) => setNewPatient({ ...newPatient, ad: e.target.value })} required />
            </div>
            <div className="field">
              <label>Soyad</label>
              <input value={newPatient.soyad} onChange={(e) => setNewPatient({ ...newPatient, soyad: e.target.value })} required />
            </div>
            <div className="field">
              <label>Doğum Tarihi</label>
              <input type="date" value={newPatient.dogum_tarihi} onChange={(e) => setNewPatient({ ...newPatient, dogum_tarihi: e.target.value })} required />
            </div>
            <div className="field">
              <label>Cinsiyet</label>
              <select value={newPatient.cinsiyet} onChange={(e) => setNewPatient({ ...newPatient, cinsiyet: e.target.value })}>
                <option value="E">Erkek (E)</option>
                <option value="K">Kadın (K)</option>
                <option value="D">Diğer (D)</option>
              </select>
            </div>
            <div className="field">
              <label>Kan Grubu</label>
              <select value={newPatient.kan_grubu} onChange={(e) => setNewPatient({ ...newPatient, kan_grubu: e.target.value })}>
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-'].map((k) => (
                  <option key={k} value={k}>{k}</option>
                ))}
              </select>
            </div>
            <div className="field">
              <label>Telefon</label>
              <input value={newPatient.telefon} onChange={(e) => setNewPatient({ ...newPatient, telefon: e.target.value })} required />
            </div>
            <div className="field">
              <label>Sigorta Türü</label>
              <select value={newPatient.sigorta_turu} onChange={(e) => setNewPatient({ ...newPatient, sigorta_turu: e.target.value })}>
                <option value="SGK">SGK (%80 İndirim)</option>
                <option value="OZEL">Özel Sigorta (%65 İndirim)</option>
                <option value="YOK">Sigortasız (%0)</option>
              </select>
            </div>
          </div>
          <div style={{ marginTop: 14 }}>
            <button type="submit" className="btn btn-primary">
              <UserPlus size={15} /> Hasta Kaydet
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
