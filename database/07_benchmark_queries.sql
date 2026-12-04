-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 07_benchmark_queries.sql
-- Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012) | Issue #8
-- İndeksli / indekssiz EXPLAIN (ANALYZE, BUFFERS) karşılaştırması.
-- Kullanım (06 çalıştırıldıktan sonra, elle):
--   psql -h localhost -U postgres -d medicore_db -f database/07_benchmark_queries.sql
-- Yöntem: BEGIN; DROP INDEX ...; EXPLAIN ...; ROLLBACK;  -> DDL transactional olduğundan
-- ROLLBACK indeksi geri getirir. Not: DROP INDEX transaction boyunca ACCESS EXCLUSIVE kilit
-- alır; yalnızca demo/test ortamında çalıştırın.
-- ============================================================================

\timing off
\pset pager off

-- ============================================================================
-- 1. B-Tree Composite — hasta geçmişi
-- ============================================================================
\echo
\echo '=== 1. B-Tree Composite: hasta geçmişi (INDEKSSIZ) ==='
BEGIN;
DROP INDEX idx_randevular_hasta_tarih;
EXPLAIN (ANALYZE, BUFFERS)
SELECT randevu_id, doktor_id, randevu_tarihi, randevu_saati, durum
FROM randevular
WHERE hasta_id = 4242
ORDER BY randevu_tarihi DESC;
ROLLBACK;

\echo '=== 1. B-Tree Composite: hasta geçmişi (INDEKSLI) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT randevu_id, doktor_id, randevu_tarihi, randevu_saati, durum
FROM randevular
WHERE hasta_id = 4242
ORDER BY randevu_tarihi DESC;

-- ============================================================================
-- 2. Partial — aktif (PLANLANDI) randevu listesi
-- ============================================================================
\echo
\echo '=== 2. Partial: aktif randevular (INDEKSSIZ) ==='
BEGIN;
DROP INDEX idx_randevular_aktif_planli;
EXPLAIN (ANALYZE, BUFFERS)
SELECT randevu_id, hasta_id, doktor_id, randevu_tarihi, randevu_saati
FROM randevular
WHERE durum = 'PLANLANDI'
  AND randevu_tarihi BETWEEN CURRENT_DATE AND CURRENT_DATE + 3
ORDER BY randevu_tarihi, randevu_saati;
ROLLBACK;

\echo '=== 2. Partial: aktif randevular (INDEKSLI) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT randevu_id, hasta_id, doktor_id, randevu_tarihi, randevu_saati
FROM randevular
WHERE durum = 'PLANLANDI'
  AND randevu_tarihi BETWEEN CURRENT_DATE AND CURRENT_DATE + 3
ORDER BY randevu_tarihi, randevu_saati;

-- ============================================================================
-- 3. Covering (INCLUDE) — ödenmemiş faturaların son 90 gün toplamı
-- ============================================================================
\echo
\echo '=== 3. Covering: gelir raporu (INDEKSSIZ) ==='
BEGIN;
DROP INDEX idx_faturalar_durum_tarih_cov;
EXPLAIN (ANALYZE, BUFFERS)
SELECT COUNT(*) AS adet, SUM(odenecek_tutar) AS toplam
FROM faturalar
WHERE odeme_durumu = 'ODENMEDI'
  AND olusturulma_tarihi >= CURRENT_DATE - 90;
ROLLBACK;

\echo '=== 3. Covering: gelir raporu (INDEKSLI) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT COUNT(*) AS adet, SUM(odenecek_tutar) AS toplam
FROM faturalar
WHERE odeme_durumu = 'ODENMEDI'
  AND olusturulma_tarihi >= CURRENT_DATE - 90;

-- ============================================================================
-- 4. GIN Trigram — hasta ad/soyad arama (ILIKE '%...%')
-- ============================================================================
\echo
\echo '=== 4. GIN Trigram: hasta arama (INDEKSSIZ) ==='
BEGIN;
DROP INDEX idx_hastalar_adsoyad_trgm;
EXPLAIN (ANALYZE, BUFFERS)
SELECT hasta_id, ad, soyad
FROM hastalar
WHERE (ad || ' ' || soyad) ILIKE '%yılmaz%';
ROLLBACK;

\echo '=== 4. GIN Trigram: hasta arama (INDEKSLI) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT hasta_id, ad, soyad
FROM hastalar
WHERE (ad || ' ' || soyad) ILIKE '%yılmaz%';

-- ============================================================================
-- 5. FK Destek İndeksi — doktorun randevu sayısı (temsilci senaryo)
-- ============================================================================
\echo
\echo '=== 5. FK Destek: doktor_id = 3 randevu sayısı (INDEKSSIZ) ==='
BEGIN;
DROP INDEX idx_randevular_doktor;
EXPLAIN (ANALYZE, BUFFERS)
SELECT COUNT(*) FROM randevular WHERE doktor_id = 3;
ROLLBACK;

\echo '=== 5. FK Destek: doktor_id = 3 randevu sayısı (INDEKSLI) ==='
EXPLAIN (ANALYZE, BUFFERS)
SELECT COUNT(*) FROM randevular WHERE doktor_id = 3;
