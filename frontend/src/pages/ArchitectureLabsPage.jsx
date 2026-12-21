// ============================================================================
// MediCore Frontend — Canlı PostgreSQL Katalog Gezgini & JSONB Tahlil Modülü
// Ön Yüz: Oğuz Han Uyar (@theOguz16 - 242802016) | Şema/Katalog: Furkan Korkmaz (@furkankorkmaz35 - 2528002008)
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Braces, Database, FlaskConical, Layers, PlusCircle } from 'lucide-react';
import { apiRequest } from '../api';

export default function ArchitectureLabsPage({ role }) {
  const [catalog, setCatalog] = useState(null);
  const [catalogTab, setCatalogTab] = useState('tables');
  const [labs, setLabs] = useState([]);
  const [labErr, setLabErr] = useState('');
  const [onlyCritical, setOnlyCritical] = useState(false);
  const [jsonKey, setJsonKey] = useState('');
  const [feedback, setFeedback] = useState(null);

  const [labForm, setLabForm] = useState({
    randevu_id: '1',
    tahlil_turu: 'Hemogram (Tam Kan Sayımı)',
    sonuc_json: '{"hemoglobin_g_dL": 13.8, "wbc_10e3": 6.4, "trombosit": 245}',
    kritik_bulgu: false,
  });

  useEffect(() => {
    apiRequest('/schema/catalog', { role })
      .then((res) => setCatalog(res))
      .catch(() => setCatalog(null));
  }, []);

  const loadLabs = () => {
    setLabErr('');
    const qs = `?critical=${onlyCritical}&key=${encodeURIComponent(jsonKey)}&limit=15`;
    apiRequest(`/labs${qs}`, { role })
      .then((res) => setLabs(res.rows || []))
      .catch((err) => {
        setLabs([]);
        setLabErr(`Erişim Hatası [${err.pgCode || err.status}]: ${err.message}`);
      });
  };

  useEffect(() => {
    loadLabs();
  }, [role, onlyCritical]);

  const handleAddLab = async (e) => {
    e.preventDefault();
    setFeedback(null);
    try {
      const res = await apiRequest('/labs', {
        method: 'POST',
        role,
        body: labForm,
      });
      setFeedback({ type: 'success', text: `${res.message} (Tahlil #${res.lab.tahlil_id})` });
      loadLabs();
    } catch (err) {
      setFeedback({ type: 'error', text: `Hata [${err.pgCode || err.status}]: ${err.message}` });
    }
  };

  return (
    <div>
      {feedback && (
        <div className={`alert ${feedback.type === 'success' ? 'alert-success' : 'alert-error'}`}>
          {feedback.text}
        </div>
      )}

      {/* Canlı PostgreSQL Sistem Kataloğu */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3><Database size={18} /> Canlı PostgreSQL Veritabanı Mimarisi &amp; Sistem Kataloğu</h3>
            <p className="card-subtitle">
              Veriler doğrudan <code className="mono">pg_class</code>, <code className="mono">pg_constraint</code>, <code className="mono">pg_proc</code>, <code className="mono">pg_views</code> ve <code className="mono">pg_trigger</code> kataloglarından okunur.
            </p>
          </div>
          {catalog && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span className="badge badge-teal">{catalog.tables.length} Tablo</span>
              <span className="badge badge-green">{catalog.constraints.length} Kısıt</span>
              <span className="badge badge-slate">{catalog.views.length} View/MV</span>
              <span className="badge badge-amber">{catalog.routines.length} SP/UDF</span>
            </div>
          )}
        </div>

        <div className="tab-strip">
          <button className={`tab-chip ${catalogTab === 'tables' ? 'active' : ''}`} onClick={() => setCatalogTab('tables')}>
            Tablolar ({catalog?.tables?.length || 0})
          </button>
          <button className={`tab-chip ${catalogTab === 'constraints' ? 'active' : ''}`} onClick={() => setCatalogTab('constraints')}>
            Kısıtlar / Constraints ({catalog?.constraints?.length || 0})
          </button>
          <button className={`tab-chip ${catalogTab === 'routines' ? 'active' : ''}`} onClick={() => setCatalogTab('routines')}>
            Stored Procedures &amp; UDF ({catalog?.routines?.length || 0})
          </button>
          <button className={`tab-chip ${catalogTab === 'views' ? 'active' : ''}`} onClick={() => setCatalogTab('views')}>
            Views &amp; Triggers ({(catalog?.views?.length || 0) + (catalog?.triggers?.length || 0)})
          </button>
        </div>

        {catalog && catalogTab === 'tables' && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Tablo Adı</th>
                  <th>Tahmini Satır Sayısı</th>
                  <th>Disk Boyutu (Tablo + İndeks)</th>
                </tr>
              </thead>
              <tbody>
                {catalog.tables.map((t) => (
                  <tr key={t.tablo_adi}>
                    <td className="mono"><strong>{t.tablo_adi}</strong></td>
                    <td>{Number(t.tahmini_satir).toLocaleString('tr-TR')}</td>
                    <td className="mono">{t.toplam_boyut}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {catalog && catalogTab === 'constraints' && (
          <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Tablo</th>
                  <th>Tür</th>
                  <th>Kısıt Adı</th>
                  <th>SQL Tanımı</th>
                </tr>
              </thead>
              <tbody>
                {catalog.constraints.map((c, idx) => (
                  <tr key={idx}>
                    <td className="mono">{c.tablo_adi}</td>
                    <td><span className="badge badge-teal">{c.kisit_turu}</span></td>
                    <td className="mono">{c.kisit_adi}</td>
                    <td className="mono" style={{ fontSize: 11.5 }}>{c.tanim}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {catalog && catalogTab === 'routines' && (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Tür</th>
                  <th>Nesne Adı</th>
                  <th>Parametreler</th>
                </tr>
              </thead>
              <tbody>
                {catalog.routines.map((r, idx) => (
                  <tr key={idx}>
                    <td>
                      <span className={`badge ${r.tur.includes('PROCEDURE') ? 'badge-amber' : 'badge-green'}`}>
                        {r.tur}
                      </span>
                    </td>
                    <td className="mono"><strong>{r.nesne_adi}</strong></td>
                    <td className="mono" style={{ fontSize: 11.5 }}>{r.parametreler}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {catalog && catalogTab === 'views' && (
          <div className="grid-2" style={{ marginBottom: 0 }}>
            <div className="table-wrap">
              <h4 style={{ margin: '0 0 10px' }}><Layers size={15} /> Görünümler (Views &amp; MV)</h4>
              <table>
                <thead>
                  <tr><th>Tür</th><th>Görünüm Adı</th></tr>
                </thead>
                <tbody>
                  {catalog.views.map((v) => (
                    <tr key={v.gorunum_adi}>
                      <td><span className="badge badge-slate">{v.tur}</span></td>
                      <td className="mono">{v.gorunum_adi}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="table-wrap">
              <h4 style={{ margin: '0 0 10px' }}>Denetim Trigger&apos;ları</h4>
              <table>
                <thead>
                  <tr><th>Trigger</th><th>Tablo</th><th>Fonksiyon</th></tr>
                </thead>
                <tbody>
                  {catalog.triggers.map((t) => (
                    <tr key={t.trigger_adi}>
                      <td className="mono">{t.trigger_adi}</td>
                      <td className="mono">{t.tablo_adi}</td>
                      <td className="mono">{t.fonksiyon_adi}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Yarı Yapısal JSONB Laboratuvar Tahlil Modülü */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3><FlaskConical size={18} /> Yarı Yapısal Laboratuvar Tahlilleri (<code className="mono">JSONB + GIN</code>)</h3>
            <p className="card-subtitle">
              Her tahlil türü farklı ölçümler içerdiği için sonuçlar <code className="mono">tahliller.sonuc_json</code> (JSONB) sütununda GIN indeksiyle tutulur.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ fontSize: 12.5, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={onlyCritical} onChange={(e) => setOnlyCritical(e.target.checked)} />
              Sadece Kritik Bulgular
            </label>
            <input
              placeholder="JSON anahtarı (ör: hba1c_yuzde)"
              value={jsonKey}
              onChange={(e) => setJsonKey(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && loadLabs()}
              style={{ padding: '6px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: 12.5 }}
            />
            <button className="btn btn-primary btn-sm" onClick={loadLabs}>
              <Braces size={14} /> JSONB Filtrele
            </button>
          </div>
        </div>

        {labErr ? (
          <div className="alert alert-error">{labErr}</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>#</th>
                  <th>Hasta (Maskeli TC)</th>
                  <th>Bölüm / Doktor</th>
                  <th>Tahlil Türü</th>
                  <th>JSONB Sonuçlar</th>
                  <th>Durum</th>
                </tr>
              </thead>
              <tbody>
                {labs.map((l) => (
                  <tr key={l.tahlil_id}>
                    <td className="mono">#{l.tahlil_id}</td>
                    <td>
                      <strong>{l.hasta_ad_soyad}</strong>
                      <div className="mono" style={{ fontSize: 11, color: '#64748b' }}>{l.maskeli_tc}</div>
                    </td>
                    <td>
                      <div>{l.bolum_adi}</div>
                      <div style={{ fontSize: 11.5, color: '#64748b' }}>{l.doktor_ad_soyad}</div>
                    </td>
                    <td><strong>{l.tahlil_turu}</strong></td>
                    <td>
                      <code className="mono" style={{ fontSize: 11.5 }}>
                        {JSON.stringify(l.sonuc_json)}
                      </code>
                    </td>
                    <td>
                      {l.kritik_bulgu ? (
                        <span className="badge badge-red">KRİTİK</span>
                      ) : (
                        <span className="badge badge-green">Normal</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Yeni JSONB Tahlil Kaydı */}
      <div className="card">
        <div className="card-header">
          <div>
            <h3><PlusCircle size={18} /> Yeni JSONB Tahlil Sonucu Ekle</h3>
            <p className="card-subtitle">Yalnızca <strong>Admin</strong> ve <strong>Doktor</strong> rolleri tahlil ekleyebilir (Sekreter &amp; Analist <code className="mono">42501</code> alır).</p>
          </div>
        </div>
        <form onSubmit={handleAddLab}>
          <div className="form-grid">
            <div className="field">
              <label>Randevu ID</label>
              <input type="number" min="1" value={labForm.randevu_id} onChange={(e) => setLabForm({ ...labForm, randevu_id: e.target.value })} required />
            </div>
            <div className="field">
              <label>Tahlil Türü</label>
              <input value={labForm.tahlil_turu} onChange={(e) => setLabForm({ ...labForm, tahlil_turu: e.target.value })} required />
            </div>
            <div className="field" style={{ gridColumn: 'span 2' }}>
              <label>JSONB Sonuç Nesnesi (<code className="mono">chk_tahliller_json_obj</code> ile doğrulanır)</label>
              <input className="mono" value={labForm.sonuc_json} onChange={(e) => setLabForm({ ...labForm, sonuc_json: e.target.value })} required />
            </div>
          </div>
          <div style={{ marginTop: 12, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
            <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" checked={labForm.kritik_bulgu} onChange={(e) => setLabForm({ ...labForm, kritik_bulgu: e.target.checked })} />
              Kritik bulgu olarak işaretle
            </label>
            <button type="submit" className="btn btn-primary">
              <PlusCircle size={15} /> JSONB Tahlil Kaydet
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
