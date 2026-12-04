// ============================================================================
// MediCore Backend — İndeks Performans Benchmark Endpoint'i
// Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012) | Issue #8
// GET /api/performance/benchmark[?senaryo=<id>]
// Not: Her senaryo transaction içinde DROP INDEX yapar (sonra ROLLBACK). DROP INDEX,
// transaction boyunca ACCESS EXCLUSIVE kilit alır; yalnızca demo ortamı için kabul edilir.
// Rol değiştirilmez; havuzdaki admin/postgres bağlantısı kullanılır.
// ============================================================================

const express = require('express');
const { pool, formatPgError } = require('../db');

const router = express.Router();

// 07_benchmark_queries.sql ile aynı 5 senaryo
const SENARYOLAR = [
  {
    id: 'btree-composite',
    strateji: 'B-Tree Composite',
    indeksler: ['idx_randevular_hasta_tarih'],
    aciklama: 'Hasta geçmişi: hasta_id eşitliği + randevu_tarihi DESC sıralaması.',
    sql: `SELECT randevu_id, doktor_id, randevu_tarihi, randevu_saati, durum
FROM randevular
WHERE hasta_id = 4242
ORDER BY randevu_tarihi DESC`,
    params: [],
  },
  {
    id: 'partial',
    strateji: 'Partial Index',
    indeksler: ['idx_randevular_aktif_planli'],
    aciklama: 'Aktif (PLANLANDI) randevular, bugünden itibaren 3 gün.',
    sql: `SELECT randevu_id, hasta_id, doktor_id, randevu_tarihi, randevu_saati
FROM randevular
WHERE durum = 'PLANLANDI'
  AND randevu_tarihi BETWEEN CURRENT_DATE AND CURRENT_DATE + 3
ORDER BY randevu_tarihi, randevu_saati`,
    params: [],
  },
  {
    id: 'covering',
    strateji: 'Covering Index (INCLUDE)',
    indeksler: ['idx_faturalar_durum_tarih_cov'],
    aciklama: 'Ödenmemiş faturaların son 90 günlük toplamı (Index Only Scan hedefi).',
    sql: `SELECT COUNT(*) AS adet, SUM(odenecek_tutar) AS toplam
FROM faturalar
WHERE odeme_durumu = 'ODENMEDI'
  AND olusturulma_tarihi >= CURRENT_DATE - 90`,
    params: [],
  },
  {
    id: 'gin-trigram',
    strateji: 'GIN Trigram',
    indeksler: ['idx_hastalar_adsoyad_trgm'],
    aciklama: "Hasta ad/soyad araması: ILIKE '%yılmaz%'.",
    sql: `SELECT hasta_id, ad, soyad
FROM hastalar
WHERE (ad || ' ' || soyad) ILIKE '%yılmaz%'`,
    params: [],
  },
  {
    id: 'fk-destek',
    strateji: 'FK Destek İndeksi',
    indeksler: ['idx_randevular_doktor'],
    aciklama: 'doktor_id = 3 olan randevu sayısı (temsilci FK senaryosu).',
    sql: 'SELECT COUNT(*) FROM randevular WHERE doktor_id = 3',
    params: [],
  },
];

// Plan ağacını gezip düğüm tiplerini ve indeks adlarını toplar
function planiTopla(node, acc) {
  if (!node) return acc;
  if (node['Node Type'] && !acc.dugumler.includes(node['Node Type'])) {
    acc.dugumler.push(node['Node Type']);
  }
  if (node['Index Name'] && !acc.indeksler.includes(node['Index Name'])) {
    acc.indeksler.push(node['Index Name']);
  }
  (node.Plans || []).forEach((p) => planiTopla(p, acc));
  return acc;
}

function olcumCikar(explainRows) {
  const kok = explainRows[0]['QUERY PLAN'][0];
  const plan = kok.Plan;
  const toplanan = planiTopla(plan, { dugumler: [], indeksler: [] });
  return {
    execution_ms: kok['Execution Time'],
    planning_ms: kok['Planning Time'],
    kok_dugum: plan['Node Type'],
    plan_dugumleri: toplanan.dugumler,
    kullanilan_indeksler: toplanan.indeksler,
    shared_hit: plan['Shared Hit Blocks'] ?? 0,
    shared_read: plan['Shared Read Blocks'] ?? 0,
  };
}

async function explain(client, s) {
  return client.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${s.sql}`, s.params);
}

async function senaryoCalistir(s) {
  const client = await pool.connect();
  try {
    // İndekssiz ölçüm: transaction içinde indeksleri düşür, ölç, geri al
    await client.query('BEGIN');
    await client.query(`DROP INDEX ${s.indeksler.join(', ')}`);
    await client.query(s.sql, s.params); // ısınma
    const indeksiz = olcumCikar((await explain(client, s)).rows);
    await client.query('ROLLBACK');

    // İndeksli ölçüm
    await client.query(s.sql, s.params); // ısınma
    const indeksli = olcumCikar((await explain(client, s)).rows);

    const hizlanma = indeksli.execution_ms > 0
      ? Math.round((indeksiz.execution_ms / indeksli.execution_ms) * 10) / 10
      : null;
    return { id: s.id, strateji: s.strateji, indeksiz, indeksli, hizlanma_kat: hizlanma };
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch (_) {
      // ignore rollback errors
    }
    const eksik = err.code === '42704' || err.code === '42P01';
    return {
      id: s.id,
      strateji: s.strateji,
      hata: eksik
        ? `İndeks bulunamadı (06_indexes_and_performance.sql çalıştırılmamış olabilir): ${err.message}`
        : err.message,
      pgCode: err.code || null,
    };
  } finally {
    client.release();
  }
}

router.get('/benchmark', async (req, res) => {
  const istenen = req.query.senaryo ? String(req.query.senaryo) : null;
  const liste = istenen ? SENARYOLAR.filter((s) => s.id === istenen) : SENARYOLAR;
  if (!liste.length) {
    return res.status(404).json({
      error: `Bilinmeyen senaryo: ${istenen}`,
      gecerli_senaryolar: SENARYOLAR.map((s) => s.id),
    });
  }
  try {
    const senaryolar = [];
    // Sıralı çalıştır: paralel DROP INDEX kilitleri ölçümü bozar
    for (const s of liste) {
      senaryolar.push(await senaryoCalistir(s));
    }
    res.json({ olcum_zamani: new Date().toISOString(), senaryolar });
  } catch (err) {
    res.status(500).json(formatPgError(err));
  }
});

module.exports = router;
