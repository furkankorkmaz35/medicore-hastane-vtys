// ============================================================================
// MediCore Frontend — 7 View + Materialized View İnceleyici & Audit Log Ekranı
// Ön Yüz: Oğuz Han Uyar (@theOguz16 - 242802016) | View'lar: Mehmet Uygun (@MehmetUygun0 - 242804009)
// ============================================================================
import React, { useEffect, useState } from 'react';
import { Eye, FileClock } from 'lucide-react';
import { apiRequest } from '../api';

const VIEWS = [
  { id: 'vw_hasta_maskeli_profil', label: 'vw_hasta_maskeli_profil', desc: 'KVKK uyumlu maskeli hasta görünümü (UDF destekli)' },
  { id: 'vw_aktif_randevular', label: 'vw_aktif_randevular', desc: 'Hasta, doktor ve bölüm birleşimli aktif randevular' },
  { id: 'vw_bolum_doluluk_ve_gelir', label: 'vw_bolum_doluluk_ve_gelir', desc: 'Poliklinik bazlı doluluk, tamamlanma oranı ve gelir' },
  { id: 'vw_doktor_is_yuku', label: 'vw_doktor_is_yuku', desc: 'Doktor bazlı iş yükü ve üretilen ciro' },
  { id: 'vw_kritik_ilac_stogu', label: 'vw_kritik_ilac_stogu', desc: 'Kritik eşik altındaki ilaç stok uyarıları' },
  { id: 'vw_hasta_tibbi_ozet', label: 'vw_hasta_tibbi_ozet', desc: 'Hasta bazlı ziyaret, reçete ve toplam ödeme özeti' },
  { id: 'vw_kritik_tahlil_sonuclari', label: 'vw_kritik_tahlil_sonuclari', desc: 'Yarı yapısal JSONB laboratuvar tahlil sonuçları (maskeli)' },
  { id: 'mv_aylik_bolum_performans', label: 'mv_aylik_bolum_performans (MV)', desc: 'Ön-hesaplanmış aylık bölüm performans Materialized View' },
];

export default function ViewsAuditPage({ role }) {
  const [selectedView, setSelectedView] = useState(VIEWS[0].id);
  const [viewRows, setViewRows] = useState([]);
  const [viewError, setViewError] = useState('');
  const [auditLogs, setAuditLogs] = useState([]);
  const [auditError, setAuditError] = useState('');

  useEffect(() => {
    setViewError('');
    apiRequest(`/views/${selectedView}`, { role })
      .then((res) => setViewRows(res.rows || []))
      .catch((err) => {
        setViewRows([]);
        setViewError(`Erişim Hatası [${err.pgCode || err.status}]: ${err.message}`);
      });
  }, [selectedView, role]);

  useEffect(() => {
    setAuditError('');
    apiRequest('/audit-logs?limit=20', { role })
      .then((res) => setAuditLogs(res.rows || []))
      .catch((err) => {
        setAuditLogs([]);
        setAuditError(`Denetim logu erişimi kapalı [${err.pgCode || err.status}]: ${err.message}`);
      });
  }, [role]);

  const activeMeta = VIEWS.find((v) => v.id === selectedView);
  const columns = viewRows[0] ? Object.keys(viewRows[0]) : [];

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h3><Eye size={18} /> Etkileşimli View &amp; Materialized View İnceleyici</h3>
            <p className="card-subtitle">6 standart View ve 1 Materialized View aktif rol ({role}) altında canlı sorgulanır.</p>
          </div>
          <span className="badge badge-teal">7 Görünüm</span>
        </div>

        <div className="tab-strip">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              className={`tab-chip mono ${selectedView === v.id ? 'active' : ''}`}
              onClick={() => setSelectedView(v.id)}
            >
              {v.label}
            </button>
          ))}
        </div>

        <p style={{ fontSize: 13, color: '#64748b', marginTop: 0 }}>{activeMeta?.desc}</p>

        {viewError ? (
          <div className="alert alert-error">{viewError}</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th key={col}>{col}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {viewRows.map((row, idx) => (
                  <tr key={idx}>
                    {columns.map((col) => (
                      <td key={col} style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {row[col] === null || row[col] === undefined ? '—' : String(row[col])}
                      </td>
                    ))}
                  </tr>
                ))}
                {!viewRows.length && (
                  <tr>
                    <td style={{ color: '#64748b' }}>Kayıt bulunamadı.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="card">
        <div className="card-header">
          <div>
            <h3><FileClock size={18} /> Trigger Tabanlı Denetim Kayıtları (<code className="mono">denetim_loglari</code>)</h3>
            <p className="card-subtitle">
              <code className="mono">trg_randevular_denetim</code> ve <code className="mono">trg_faturalar_denetim</code> tarafından otomatik oluşturulur (Yalnızca Admin görebilir).
            </p>
          </div>
        </div>

        {auditError ? (
          <div className="alert alert-error">{auditError}</div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Log #</th>
                  <th>Tablo</th>
                  <th>İşlem</th>
                  <th>Kayıt ID</th>
                  <th>Aktif Rol</th>
                  <th>Detay</th>
                </tr>
              </thead>
              <tbody>
                {auditLogs.map((l) => (
                  <tr key={l.log_id}>
                    <td className="mono">#{l.log_id}</td>
                    <td className="mono">{l.tablo_adi}</td>
                    <td><span className="badge badge-teal">{l.islem_tipi}</span></td>
                    <td className="mono">{l.kayit_id}</td>
                    <td className="mono">{l.aktif_rol}</td>
                    <td>{l.detay}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
