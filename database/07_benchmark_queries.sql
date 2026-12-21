-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 07_benchmark_queries.sql | Issue #8
-- Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012)
-- İndeks Öncesi / Sonrası EXPLAIN (ANALYZE, BUFFERS) Performans Kıyaslaması
-- ============================================================================

-- TEST 1: B-Tree Composite Index vs Sequential Scan (51.600+ randevu üzerinde)
\echo '=== TEST 1A: INDEKS OLMADAN (enable_indexscan = off) ==='
BEGIN;
SET LOCAL enable_indexscan = off;
SET LOCAL enable_bitmapscan = off;
EXPLAIN (ANALYZE, BUFFERS)
SELECT randevu_id, hasta_id, randevu_tarihi, randevu_saati, durum
FROM randevular
WHERE doktor_id = 3
  AND randevu_tarihi BETWEEN CURRENT_DATE - 30 AND CURRENT_DATE
  AND durum = 'TAMAMLANDI'
ORDER BY randevu_tarihi DESC;
ROLLBACK;

\echo '=== TEST 1B: COMPOSITE B-TREE INDEKS ILE ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT randevu_id, hasta_id, randevu_tarihi, randevu_saati, durum
FROM randevular
WHERE doktor_id = 3
  AND randevu_tarihi BETWEEN CURRENT_DATE - 30 AND CURRENT_DATE
  AND durum = 'TAMAMLANDI'
ORDER BY randevu_tarihi DESC;

-- TEST 2: Covering Index (Index-Only Scan) — Ödenen fatura cirosu
\echo '=== TEST 2: COVERING INDEX (INDEX-ONLY SCAN) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT COUNT(*), SUM(odenecek_tutar), SUM(toplam_tutar)
FROM faturalar
WHERE odeme_durumu = 'ODENDI'
  AND odeme_tarihi >= CURRENT_DATE - 60;

-- TEST 3: Partial Index — Sadece aktif (PLANLANDI) randevular
\echo '=== TEST 3: PARTIAL INDEX (WHERE durum = PLANLANDI) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT randevu_id, doktor_id, randevu_tarihi, randevu_saati
FROM randevular
WHERE durum = 'PLANLANDI'
  AND randevu_tarihi >= CURRENT_DATE
ORDER BY randevu_tarihi, randevu_saati;

-- TEST 4: GIN Trigram Index — Hasta ad-soyad içinde ILIKE araması
\echo '=== TEST 4: GIN TRIGRAM INDEX (ILIKE) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT hasta_id, ad, soyad, sigorta_turu
FROM hastalar
WHERE (ad || ' ' || soyad) ILIKE '%Korkmaz%';

-- TEST 5: Materialized View vs Canlı Join Raporu
\echo '=== TEST 5A: CANLI VIEW (vw_bolum_doluluk_ve_gelir) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM vw_bolum_doluluk_ve_gelir;

\echo '=== TEST 5B: MATERIALIZED VIEW (mv_aylik_bolum_performans) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT * FROM mv_aylik_bolum_performans ORDER BY ay DESC, bolum_id;

-- TEST 6: İndeks Boyutları Raporu (Partial Index avantajı görülür)
\echo '=== INDEKS BOYUTLARI ==='
SELECT
    tablename,
    indexname,
    pg_size_pretty(pg_relation_size(indexname::regclass)) AS indeks_boyutu
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY pg_relation_size(indexname::regclass) DESC;
