// ============================================================================
// MediCore Frontend — Canlı EXPLAIN (ANALYZE, BUFFERS) Performans Laboratuvarı
// Ön Yüz: Oğuz Han Uyar (@theOguz16 - 242802016) | İndeks & Benchmark: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012)
// ============================================================================
import React, { useState } from 'react';
import { Gauge, HardDrive, Play, Zap } from 'lucide-react';
import { apiRequest } from '../api';

export default function PerformancePage({ role }) {
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  const runBenchmark = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/performance/benchmark', { method: 'POST', role });
      setData(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div>
      <div className="card">
        <div className="card-header">
          <div>
            <h3><Gauge size={18} /> Canlı Sorgu Performansı Laboratuvarı (<code className="mono">EXPLAIN ANALYZE</code>)</h3>
            <p className="card-subtitle">
              51.600+ randevu, 36.000+ fatura ve 10.000 hasta üzerinde 5 farklı indeksleme stratejisinin gerçek zamanlı kıyaslaması.
            </p>
          </div>
          <button className="btn btn-primary" onClick={runBenchmark} disabled={loading}>
            <Play size={15} /> {loading ? 'Ölçülüyor...' : 'Canlı Benchmark Çalıştır'}
          </button>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        {!data && !loading && (
          <div className="alert alert-info">
            Sunum sırasında yukarıdaki <strong>&ldquo;Canlı Benchmark Çalıştır&rdquo;</strong> butonuna tıklayarak B-Tree Composite, Partial Index, Covering Index (Index-Only Scan), GIN Trigram (<code className="mono">pg_trgm</code>) ve Materialized View performans kazançlarını milisaniye bazında canlı ölçebilirsiniz.
          </div>
        )}

        {data?.results && (
          <div className="bench-grid">
            {data.results.map((r) => (
              <div key={r.id} className="bench-card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  <div>
                    <strong style={{ fontSize: 14 }}>{r.title}</strong>
                    <div className="mono" style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>{r.indexName}</div>
                  </div>
                  <span className="badge badge-green">
                    <Zap size={13} /> {r.speedup}x hızlanma
                  </span>
                </div>

                <div className="bench-row">
                  <span>İndeks / MV Öncesi:</span>
                  <strong style={{ color: '#dc2626' }}>{r.withoutIndex.executionTimeMs} ms</strong>
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  Plan: <code className="mono">{r.withoutIndex.scanStrategy}</code> ({r.withoutIndex.sharedHitBlocks} buffer hit)
                </div>

                <div className="bench-row">
                  <span>Optimize Sonrası:</span>
                  <strong style={{ color: '#059669' }}>{r.withIndex.executionTimeMs} ms</strong>
                </div>
                <div style={{ fontSize: 11.5, color: '#64748b' }}>
                  Plan: <code className="mono">{r.withIndex.scanStrategy}</code> ({r.withIndex.sharedHitBlocks} buffer hit · {r.withIndex.actualRows} satır)
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {data?.indexSizes?.length > 0 && (
        <div className="card">
          <div className="card-header">
            <div>
              <h3><HardDrive size={18} /> İndeks Disk Boyutları</h3>
              <p className="card-subtitle">Partial Index (<code className="mono">idx_randevular_sadece_planlandi</code>) yalnızca aktif kayıtları tuttuğu için diskte çok daha az yer kaplar.</p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Tablo</th>
                  <th>İndeks Adı</th>
                  <th>Disk Boyutu</th>
                </tr>
              </thead>
              <tbody>
                {data.indexSizes.map((idx) => (
                  <tr key={idx.indexname}>
                    <td className="mono">{idx.tablename}</td>
                    <td className="mono">{idx.indexname}</td>
                    <td><strong>{idx.boyut}</strong></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
