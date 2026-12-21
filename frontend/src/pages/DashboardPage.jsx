// ============================================================================
// MediCore Frontend — Genel Bakış (Dashboard, CSV İndirme, Stok İkmali)
// Sorumlu: Oğuz Han Uyar (@theOguz16 - 242802016) | Issue #9
// ============================================================================
import React, { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CalendarCheck,
  Database,
  Download,
  PackagePlus,
  TrendingUp,
  Users,
} from 'lucide-react';
import { apiRequest } from '../api';

const fmtMoney = (v) =>
  new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY', maximumFractionDigits: 0 }).format(
    Number(v || 0)
  );

const fmtInt = (v) => new Intl.NumberFormat('tr-TR').format(Number(v || 0));

export default function DashboardPage({ role, health }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  const loadDashboard = () => {
    setLoading(true);
    setError('');
    apiRequest('/dashboard', { role })
      .then((res) => setData(res))
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    setNotice('');
    loadDashboard();
  }, [role]);

  const handleRestock = async (ilacId) => {
    setNotice('');
    setError('');
    try {
      const res = await apiRequest(`/medications/${ilacId}/restock`, {
        method: 'POST',
        role,
        body: { miktar: 50, aciklama: 'Dashboard hızlı stok ikmali' },
      });
      setNotice(res.message);
      loadDashboard();
    } catch (err) {
      setError(`Stok Ekleme Reddedildi [${err.pgCode || err.status}]: ${err.message}`);
    }
  };

  const handleExportCsv = () => {
    window.open(`/api/reports/export/departments.csv?role=${encodeURIComponent(role)}`, '_blank');
  };

  const maxGelir = Math.max(...(data?.bolumler || []).map((b) => Number(b.brut_gelir || 0)), 1);
  const maxAyCiro = Math.max(...(data?.aylikTrend || []).map((a) => Number(a.toplam_ciro || 0)), 1);

  return (
    <div>
      {error && <div className="alert alert-error">{error}</div>}
      {notice && <div className="alert alert-success">{notice}</div>}

      <div className="kpi-grid">
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Kayıtlı Hasta</div>
            <div className="kpi-value">{fmtInt(health?.counts?.hasta_sayisi)}</div>
            <div className="kpi-sub">3NF Normalize hastalar</div>
          </div>
          <div className="kpi-icon"><Users size={20} /></div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Toplam Randevu</div>
            <div className="kpi-value">{fmtInt(health?.counts?.randevu_sayisi)}</div>
            <div className="kpi-sub">Performans testi veri seti</div>
          </div>
          <div className="kpi-icon"><CalendarCheck size={20} /></div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Tamamlanan Muayene</div>
            <div className="kpi-value">{fmtInt(health?.counts?.muayene_sayisi)}</div>
            <div className="kpi-sub">{fmtInt(health?.counts?.recete_sayisi)} adet reçete</div>
          </div>
          <div className="kpi-icon"><Activity size={20} /></div>
        </div>
        <div className="kpi-card">
          <div>
            <div className="kpi-label">Kesilen Fatura</div>
            <div className="kpi-value">{fmtInt(health?.counts?.fatura_sayisi)}</div>
            <div className="kpi-sub">{health?.counts?.bolum_sayisi || 8} poliklinik / {health?.counts?.doktor_sayisi || 16} doktor</div>
          </div>
          <div className="kpi-icon"><Database size={20} /></div>
        </div>
      </div>

      {loading ? (
        <div className="card">Rapor görünümleri yükleniyor...</div>
      ) : (
        <>
          <div className="grid-2">
            <div className="card">
              <div className="card-header">
                <div>
                  <h3><Building2 size={18} /> Bölüm Doluluk & Gelir Raporu</h3>
                  <p className="card-subtitle">Kaynak: <code className="mono">vw_bolum_doluluk_ve_gelir</code></p>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <button className="btn btn-outline btn-sm" onClick={handleExportCsv}>
                    <Download size={14} /> Excel (CSV)
                  </button>
                  <span className="badge badge-teal">View #3</span>
                </div>
              </div>
              {data?.bolumler?.length ? (
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Poliklinik</th>
                        <th>Randevu</th>
                        <th>Tamamlanma</th>
                        <th>Brüt Gelir</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.bolumler.map((b) => (
                        <tr key={b.bolum_id}>
                          <td>
                            <strong>{b.bolum_adi}</strong>
                            <div style={{ fontSize: 11.5, color: '#64748b' }}>Kat {b.kat_no} · {b.doktor_sayisi} doktor</div>
                          </td>
                          <td>{fmtInt(b.toplam_randevu)}</td>
                          <td><span className="badge badge-green">%{b.tamamlanma_orani_yuzde}</span></td>
                          <td>
                            <div style={{ fontWeight: 700, marginBottom: 4 }}>{fmtMoney(b.brut_gelir)}</div>
                            <div className="bar-track">
                              <div className="bar-fill" style={{ width: `${Math.round((Number(b.brut_gelir) / maxGelir) * 100)}%` }} />
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="alert alert-info">Aktif rol ({role}) bu görünümü görüntüleme yetkisine sahip değil.</div>
              )}
            </div>

            <div className="card">
              <div className="card-header">
                <div>
                  <h3><TrendingUp size={18} /> Aylık Hastane Ciro Trendi</h3>
                  <p className="card-subtitle">Kaynak: <code className="mono">mv_aylik_bolum_performans</code></p>
                </div>
                <span className="badge badge-slate">Materialized View</span>
              </div>
              {data?.aylikTrend?.length ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {data.aylikTrend.map((row) => (
                    <div key={row.ay}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 4 }}>
                        <strong>{row.ay}</strong>
                        <span>{fmtInt(row.randevu_sayisi)} randevu · <strong>{fmtMoney(row.toplam_ciro)}</strong></span>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${Math.round((Number(row.toplam_ciro) / maxAyCiro) * 100)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="alert alert-info">
                  Materialized View (<code className="mono">mv_aylik_bolum_performans</code>) sadece <strong>Admin</strong> ve <strong>Analist</strong> rollerine açıktır.
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <div>
                <h3><AlertTriangle size={18} color="#d97706" /> Kritik İlaç Stoğu Uyarıları</h3>
                <p className="card-subtitle">Kaynak: <code className="mono">vw_kritik_ilac_stogu</code></p>
              </div>
              <span className="badge badge-amber">Stok &le; Kritik Eşik</span>
            </div>
            {data?.kritikIlaclar?.length ? (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Barkod</th>
                      <th>İlaç Adı</th>
                      <th>Etken Madde</th>
                      <th>Mevcut Stok</th>
                      <th>Kritik Eşik</th>
                      <th>Toplam Reçete Edilen</th>
                      <th>Hızlı İkmal (SP #4)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.kritikIlaclar.map((i) => (
                      <tr key={i.ilac_id}>
                        <td className="mono">{i.barkod}</td>
                        <td><strong>{i.ilac_adi}</strong></td>
                        <td>{i.etken_madde}</td>
                        <td><span className="badge badge-red">{i.stok_miktari} adet</span></td>
                        <td>{i.kritik_esik} adet</td>
                        <td>{fmtInt(i.toplam_recete_edilen)} kutu</td>
                        <td>
                          <button className="btn btn-primary btn-sm" onClick={() => handleRestock(i.ilac_id)}>
                            <PackagePlus size={13} /> +50 Stok
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="alert alert-info">Bu görünüm ({role}) için yetkili değil veya kritik seviyede ilaç bulunmuyor.</div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
