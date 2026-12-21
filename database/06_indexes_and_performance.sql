-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 06_indexes_and_performance.sql | Issue #8
-- Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012)
-- Sorgu Performansı İçin 5 Farklı İndeksleme & Optimizasyon Stratejisi
-- ============================================================================

-- STRATEJİ 1: B-Tree Composite Index (Doktor + Tarih + Durum filtreli sorgular için)
-- Sütun sırası önemlidir: Eşitlik filtresi (doktor_id) başa, aralık/sıralama (tarih DESC) sonraya konur.
CREATE INDEX IF NOT EXISTS idx_randevular_doktor_tarih_durum
    ON randevular (doktor_id, randevu_tarihi DESC, durum);

-- STRATEJİ 2: Partial Index (Sadece aktif 'PLANLANDI' randevuları indeksler - %95+ daha küçük)
-- 51.648 kaydın sadece ~128'i aktif olduğu için diskte yalnızca 16 KB yer kaplar ve 37x-51x hızlanır.
CREATE INDEX IF NOT EXISTS idx_randevular_sadece_planlandi
    ON randevular (randevu_tarihi, randevu_saati)
    WHERE durum = 'PLANLANDI';

-- STRATEJİ 3: Covering Index (INCLUDE ile Index-Only Scan sağlar - Heap erişimi sıfırlanır)
-- SUM(odenecek_tutar) için gerekli sütunlar indeksin yaprak düğümüne eklendiği için ana tabloya gidilmez.
CREATE INDEX IF NOT EXISTS idx_faturalar_odeme_covering
    ON faturalar (odeme_durumu, odeme_tarihi)
    INCLUDE (odenecek_tutar, toplam_tutar);

-- STRATEJİ 4: GIN Trigram Index (pg_trgm ile '%metin%' şeklindeki ILIKE aramalarını hızlandırır)
-- Standart B-Tree indeksler başında '%' olan LIKE/ILIKE aramalarında çalışmaz; GIN trigram metni 3'lü parçalara böler.
CREATE INDEX IF NOT EXISTS idx_hastalar_ad_soyad_trgm
    ON hastalar USING GIN ((ad || ' ' || soyad) gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_muayeneler_tani_trgm
    ON muayeneler USING GIN (tani_aciklama gin_trgm_ops);

-- STRATEJİ 5: Foreign Key & Join Destek İndeksleri
CREATE INDEX IF NOT EXISTS idx_randevular_hasta_tarih
    ON randevular (hasta_id, randevu_tarihi DESC);

CREATE INDEX IF NOT EXISTS idx_recete_detaylari_ilac
    ON recete_detaylari (ilac_id);

-- PostgreSQL sorgu planlayıcısı (Query Planner) istatistiklerini güncelle
ANALYZE bolumler;
ANALYZE doktorlar;
ANALYZE hastalar;
ANALYZE randevular;
ANALYZE muayeneler;
ANALYZE ilaclar;
ANALYZE receteler;
ANALYZE recete_detaylari;
ANALYZE faturalar;
ANALYZE mv_aylik_bolum_performans;
