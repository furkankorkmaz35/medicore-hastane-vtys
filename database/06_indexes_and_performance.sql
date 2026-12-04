-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 06_indexes_and_performance.sql
-- Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012) | Issue #8
-- 5 Farklı İndeksleme Stratejisi: B-Tree Composite, Partial, Covering (INCLUDE),
-- GIN Trigram ve FK Destek İndeksleri.
-- Önce/sonra ölçümü için: 07_benchmark_queries.sql veya GET /api/performance/benchmark
-- Script tekrar çalıştırılabilir (IF NOT EXISTS). pg_trgm 01 dosyasında kurulur.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ----------------------------------------------------------------------------
-- STRATEJİ 1 — B-Tree Composite
-- Hızlandırdığı sorgu (hasta geçmişi):
--   SELECT ... FROM randevular WHERE hasta_id = 4242 ORDER BY randevu_tarihi DESC;
-- hasta_id eşitliği + tarih sıralaması tek indeks taramasıyla (ayrı Sort olmadan) çözülür.
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_randevular_hasta_tarih
    ON randevular (hasta_id, randevu_tarihi DESC);

-- ----------------------------------------------------------------------------
-- STRATEJİ 2 — Partial (Kısmi) İndeks
-- Hızlandırdığı sorgu (aktif randevu listesi):
--   SELECT ... FROM randevular WHERE durum = 'PLANLANDI'
--     AND randevu_tarihi BETWEEN CURRENT_DATE AND CURRENT_DATE + 3
--   ORDER BY randevu_tarihi, randevu_saati;
-- 51 bin satırın yalnızca ~128'i PLANLANDI; indeks sadece bunları içerdiği için çok küçüktür.
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_randevular_aktif_planli
    ON randevular (randevu_tarihi, randevu_saati)
    WHERE durum = 'PLANLANDI';

-- ----------------------------------------------------------------------------
-- STRATEJİ 3 — Covering (INCLUDE) İndeks
-- Hızlandırdığı sorgu (gelir raporu):
--   SELECT SUM(odenecek_tutar) FROM faturalar
--   WHERE odeme_durumu = 'ODENMEDI' AND olusturulma_tarihi >= CURRENT_DATE - 90;
-- odenecek_tutar indekse INCLUDE ile taşındığı için tabloya gitmeden Index Only Scan yapılır.
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_faturalar_durum_tarih_cov
    ON faturalar (odeme_durumu, olusturulma_tarihi)
    INCLUDE (odenecek_tutar);

-- ----------------------------------------------------------------------------
-- STRATEJİ 4 — GIN Trigram (pg_trgm)
-- Hızlandırdığı sorgu (core.js GET /patients arama):
--   WHERE (ad || ' ' || soyad) ILIKE '%yılmaz%'
-- İfade indeksi core.js'deki ifadeyle birebir aynıdır; baştan joker (%x%) aramalarını B-Tree
-- yapamaz, trigram GIN yapar.
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_hastalar_adsoyad_trgm
    ON hastalar USING gin ((ad || ' ' || soyad) gin_trgm_ops);

-- Not: tc_kimlik_no CHAR(11) (bpchar) olduğundan `tc_kimlik_no ILIKE ...` bpchar operatörünü
-- kullanır ve text tabanlı gin_trgm_ops indeksinden yararlanamaz. TC araması da indekslenmek
-- istenirse indeks ((tc_kimlik_no::text) gin_trgm_ops) olarak açılmalı ve sorgu
-- tc_kimlik_no::text ILIKE ... şeklinde yazılmalıdır.

-- ----------------------------------------------------------------------------
-- STRATEJİ 5 — FK Destek İndeksleri
-- PostgreSQL FK kolonlarına otomatik indeks açmaz. Bu indeksler:
--   * JOIN'leri (randevular-doktorlar, recete_detaylari-ilaclar, doktorlar-bolumler),
--   * ana tablodaki DELETE/UPDATE sırasındaki FK kontrollerini hızlandırır.
-- Örnek sorgu: SELECT COUNT(*) FROM randevular WHERE doktor_id = 3;
-- (hasta_id zaten idx_randevular_hasta_tarih ile; recete_detaylari.recete_id PK'nin ilk kolonu,
--  muayeneler/faturalar/receteler FK'leri UNIQUE olduğundan ekstra indeks gerekmez.)
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_randevular_doktor
    ON randevular (doktor_id);

CREATE INDEX IF NOT EXISTS idx_recete_detaylari_ilac
    ON recete_detaylari (ilac_id);

CREATE INDEX IF NOT EXISTS idx_doktorlar_bolum
    ON doktorlar (bolum_id);

-- ----------------------------------------------------------------------------
-- İstatistikleri güncelle (+ visibility map: Index Only Scan için VACUUM gerekir)
-- ----------------------------------------------------------------------------
VACUUM (ANALYZE) randevular;
VACUUM (ANALYZE) faturalar;
VACUUM (ANALYZE) hastalar;
VACUUM (ANALYZE) recete_detaylari;
VACUUM (ANALYZE) doktorlar;
