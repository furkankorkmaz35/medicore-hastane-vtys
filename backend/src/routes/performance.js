// ============================================================================
// MediCore Backend — Canlı Performans Laboratuvarı (EXPLAIN ANALYZE API)
// Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012) | Issue #8
// İndeks Öncesi vs İndeks Sonrası Sorgu Performansı Kıyaslaması
// ============================================================================

const express = require('express');
const { pool, formatPgError } = require('../db');

const router = express.Router();

// EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) çıktısından süre, taranan satır,
// bellek bloğu (buffer hit) ve sorgu planı adımlarını (Seq Scan / Index Scan vb.) ayıklar.
function extractPlanSummary(explainJson) {
  const root = explainJson[0];
  const plan = root.Plan;
  const nodeTypes = [];
  const walk = (node) => {
    if (!node) return;
    nodeTypes.push(node['Node Type']);
    if (Array.isArray(node.Plans)) node.Plans.forEach(walk);
  };
  walk(plan);
  return {
    executionTimeMs: Number((root['Execution Time'] || 0).toFixed(3)),
    planningTimeMs: Number((root['Planning Time'] || 0).toFixed(3)),
    actualRows: plan['Actual Rows'],
    sharedHitBlocks: plan['Shared Hit Blocks'] || 0,
    sharedReadBlocks: plan['Shared Read Blocks'] || 0,
    scanStrategy: nodeTypes.slice(0, 3).join(' -> '),
  };
}

router.post('/performance/benchmark', async (req, res) => {
  const tests = [
    {
      id: 'composite_btree',
      title: 'B-Tree Composite Index (Doktor + Tarih + Durum)',
      indexName: 'idx_randevular_doktor_tarih_durum',
      sql: `
        SELECT randevu_id, hasta_id, randevu_tarihi, randevu_saati
        FROM randevular
        WHERE doktor_id = 3
          AND randevu_tarihi BETWEEN CURRENT_DATE - 30 AND CURRENT_DATE
          AND durum = 'TAMAMLANDI'
        ORDER BY randevu_tarihi DESC
      `,
    },
    {
      id: 'partial_index',
      title: 'Partial Index (Sadece Aktif PLANLANDI Randevular)',
      indexName: 'idx_randevular_sadece_planlandi',
      sql: `
        SELECT randevu_id, doktor_id, randevu_tarihi, randevu_saati
        FROM randevular
        WHERE durum = 'PLANLANDI'
          AND randevu_tarihi >= CURRENT_DATE
        ORDER BY randevu_tarihi, randevu_saati
      `,
    },
    {
      id: 'covering_index',
      title: 'Covering Index / Index-Only Scan (Ödenen Fatura Cirosu)',
      indexName: 'idx_faturalar_odeme_covering',
      sql: `
        SELECT COUNT(*), SUM(odenecek_tutar), SUM(toplam_tutar)
        FROM faturalar
        WHERE odeme_durumu = 'ODENDI'
          AND odeme_tarihi >= CURRENT_DATE - 60
      `,
    },
    {
      id: 'gin_trigram',
      title: 'GIN Trigram Index (pg_trgm ile ILIKE %Korkmaz% Araması)',
      indexName: 'idx_hastalar_ad_soyad_trgm',
      sql: `
        SELECT hasta_id, ad, soyad, sigorta_turu
        FROM hastalar
        WHERE (ad || ' ' || soyad) ILIKE '%Korkmaz%'
      `,
    },
  ];

  const client = await pool.connect();
  try {
    // Soğuk önbellek (cold-cache) sapmasını önlemek için kısa shared_buffers ısındırması
    await client.query('SELECT COUNT(*) FROM randevular');
    await client.query('SELECT COUNT(*) FROM faturalar');
    await client.query('SELECT COUNT(*) FROM hastalar');

    const results = [];
    for (const t of tests) {
      // 1) İndeks kapalı (Sequential Scan simülasyonu — sadece bu transaction'da geçerli)
      await client.query('BEGIN');
      await client.query('SET LOCAL enable_indexscan = off');
      await client.query('SET LOCAL enable_indexonlyscan = off');
      await client.query('SET LOCAL enable_bitmapscan = off');
      const noIdxRes = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${t.sql}`);
      await client.query('ROLLBACK');

      // 2) İndeks aktif (PostgreSQL sorgu planlayıcısı en hızlı indeksi otomatik seçer)
      await client.query('BEGIN');
      const withIdxRes = await client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${t.sql}`);
      await client.query('ROLLBACK');

      const withoutIndex = extractPlanSummary(noIdxRes.rows[0]['QUERY PLAN']);
      const withIndex = extractPlanSummary(withIdxRes.rows[0]['QUERY PLAN']);
      const speedup =
        withIndex.executionTimeMs > 0
          ? Number((withoutIndex.executionTimeMs / withIndex.executionTimeMs).toFixed(1))
          : 1;

      results.push({
        id: t.id,
        title: t.title,
        indexName: t.indexName,
        withoutIndex,
        withIndex,
        speedup,
      });
    }

    // 5) Materialized View vs Canlı Aggregation View kıyaslaması
    const liveViewRes = await client.query(
      'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM vw_bolum_doluluk_ve_gelir'
    );
    const matViewRes = await client.query(
      'EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) SELECT * FROM mv_aylik_bolum_performans'
    );
    const liveSummary = extractPlanSummary(liveViewRes.rows[0]['QUERY PLAN']);
    const matSummary = extractPlanSummary(matViewRes.rows[0]['QUERY PLAN']);
    results.push({
      id: 'materialized_view',
      title: 'Materialized View (Ön-Hesaplanmış Aylık Rapor vs Canlı Join)',
      indexName: 'mv_aylik_bolum_performans',
      withoutIndex: liveSummary,
      withIndex: matSummary,
      speedup:
        matSummary.executionTimeMs > 0
          ? Number((liveSummary.executionTimeMs / matSummary.executionTimeMs).toFixed(1))
          : 1,
    });

    const indexSizes = (
      await client.query(`
        SELECT tablename, indexname, pg_size_pretty(pg_relation_size(indexname::regclass)) AS boyut
        FROM pg_indexes
        WHERE schemaname = 'public'
        ORDER BY pg_relation_size(indexname::regclass) DESC
        LIMIT 12
      `)
    ).rows;

    res.json({ results, indexSizes });
  } catch (err) {
    res.status(500).json(formatPgError(err));
  } finally {
    client.release();
  }
});

module.exports = router;
