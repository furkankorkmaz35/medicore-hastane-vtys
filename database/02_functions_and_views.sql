-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 02_functions_and_views.sql | Issue #5
-- Sorumlu: Mehmet Uygun (@MehmetUygun0 - 242804009)
-- 6 Kullanıcı Tanımlı Fonksiyon (UDF) + 6 View + 1 Materialized View
-- ============================================================================

-- ============================================================================
-- KULLANICI TANIMLI FONKSİYONLAR (UDF — İster: En az 2 adet -> 6 adet)
-- ============================================================================

-- UDF 1: TC Kimlik Numarası Maskeleme (Örn: 45281930412 -> 452******12)
-- IMMUTABLE: Aynı girdide her zaman aynı çıktıyı verir -> PostgreSQL indeks/optimizasyon yapabilir.
CREATE OR REPLACE FUNCTION fn_tc_maskele(p_tc VARCHAR)
RETURNS VARCHAR
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    IF p_tc IS NULL OR length(trim(p_tc)) < 5 THEN
        RETURN '***';
    END IF;
    RETURN left(trim(p_tc), 3) || '******' || right(trim(p_tc), 2);
END;
$$;

-- UDF 2: Telefon Numarası Maskeleme (Örn: 05321234567 -> 0532***4567)
CREATE OR REPLACE FUNCTION fn_telefon_maskele(p_tel VARCHAR)
RETURNS VARCHAR
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    IF p_tel IS NULL OR length(trim(p_tel)) < 7 THEN
        RETURN '***';
    END IF;
    RETURN left(trim(p_tel), 4) || '***' || right(trim(p_tel), 4);
END;
$$;

-- UDF 3: E-posta Adresi Maskeleme (Örn: furkan.korkmaz@mail.com -> fu***@mail.com)
CREATE OR REPLACE FUNCTION fn_email_maskele(p_email VARCHAR)
RETURNS VARCHAR
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
    v_at INT;
BEGIN
    IF p_email IS NULL OR position('@' IN p_email) = 0 THEN
        RETURN NULL;
    END IF;
    v_at := position('@' IN p_email);
    RETURN left(p_email, LEAST(2, v_at - 1)) || '***' || substring(p_email FROM v_at);
END;
$$;

-- UDF 4: Sigorta Türüne Göre İndirim Tutarı Hesaplama
CREATE OR REPLACE FUNCTION fn_sigorta_indirim_hesapla(
    p_tutar   NUMERIC,
    p_sigorta VARCHAR
)
RETURNS NUMERIC
LANGUAGE plpgsql
IMMUTABLE
AS $$
BEGIN
    IF p_tutar IS NULL OR p_tutar <= 0 THEN
        RETURN 0.00;
    END IF;

    RETURN CASE UPPER(COALESCE(p_sigorta, 'YOK'))
        WHEN 'SGK'  THEN ROUND(p_tutar * 0.80, 2)  -- %80 SGK kapsamı
        WHEN 'OZEL' THEN ROUND(p_tutar * 0.65, 2)  -- %65 Özel sağlık sigortası
        ELSE 0.00
    END;
END;
$$;

-- UDF 5: Hasta Yaş Hesaplama
CREATE OR REPLACE FUNCTION fn_hasta_yas_hesapla(p_dogum_tarihi DATE)
RETURNS INT
LANGUAGE sql
STABLE
AS $$
    SELECT EXTRACT(YEAR FROM AGE(CURRENT_DATE, p_dogum_tarihi))::INT;
$$;

-- UDF 6: Doktorun Belirli Bir Gündeki Müsait Saat Dilimlerini Döndüren Tablo Fonksiyonu
-- RETURNS TABLE: Skaler değer değil doğrudan tablo döndürür (SELECT * FROM fn_doktor_musaitlik_getir(1, '2026-12-22')).
-- generate_series(0, 15): 09:00'dan 16:30'a 30 dk aralıklarla 16 slot üretir, öğle arasını (12:00, 12:30) çıkarır.
-- Sadece aktif ve mevcut doktorlar için slot döner (olmayan doktor ID=999 boş döner).
CREATE OR REPLACE FUNCTION fn_doktor_musaitlik_getir(
    p_doktor_id INT,
    p_tarih     DATE
)
RETURNS TABLE (
    saat    TIME,
    musait  BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    WITH slotlar AS (
        SELECT (TIME '09:00:00' + (s * INTERVAL '30 minutes'))::TIME AS slot_saat
        FROM generate_series(0, 15) AS s
        WHERE (TIME '09:00:00' + (s * INTERVAL '30 minutes'))::TIME NOT IN (TIME '12:00:00', TIME '12:30:00')
    )
    SELECT
        sl.slot_saat AS saat,
        (
            p_tarih > CURRENT_DATE
            OR (p_tarih = CURRENT_DATE AND sl.slot_saat >= LOCALTIME)
        )
        AND NOT EXISTS (
            SELECT 1
            FROM randevular r
            WHERE r.doktor_id = p_doktor_id
              AND r.randevu_tarihi = p_tarih
              AND r.randevu_saati = sl.slot_saat
              AND r.durum <> 'IPTAL'
        ) AS musait
    FROM slotlar sl
    WHERE EXISTS (
        SELECT 1
        FROM doktorlar d
        WHERE d.doktor_id = p_doktor_id
          AND d.aktif = TRUE
    )
    ORDER BY sl.slot_saat;
$$;

-- ============================================================================
-- VIEW'LAR (İster: En az 5 adet -> 6 View + 1 Materialized View)
-- ============================================================================

-- VIEW 1: Maskeli Hasta Profili (KVKK uyumlu — Sekreter, Doktor ve Analist rolleri için)
-- ÖNEMLİ: PostgreSQL'de View varsayılan olarak view sahibinin yetkisiyle çalışır.
-- Bu sayede rol_sekreter ham 'hastalar' tablosunu okuyamaz (42501 alır),
-- ama bu View üzerinden sadece maskeli TC/telefon/e-posta sütunlarını güvenle okur.
CREATE OR REPLACE VIEW vw_hasta_maskeli_profil AS
SELECT
    h.hasta_id,
    fn_tc_maskele(h.tc_kimlik_no)           AS maskeli_tc,
    h.ad,
    h.soyad,
    h.ad || ' ' || h.soyad                  AS ad_soyad,
    fn_hasta_yas_hesapla(h.dogum_tarihi)    AS yas,
    h.cinsiyet,
    h.kan_grubu,
    fn_telefon_maskele(h.telefon)           AS maskeli_telefon,
    fn_email_maskele(h.email)               AS maskeli_email,
    h.sigorta_turu,
    h.kayit_tarihi
FROM hastalar h;

-- VIEW 2: Aktif Randevu Listesi (Hasta, Doktor ve Bölüm bilgileriyle birleştirilmiş)
CREATE OR REPLACE VIEW vw_aktif_randevular AS
SELECT
    r.randevu_id,
    r.randevu_tarihi,
    r.randevu_saati,
    r.durum,
    r.sikayet,
    h.hasta_id,
    h.ad || ' ' || h.soyad                   AS hasta_ad_soyad,
    fn_tc_maskele(h.tc_kimlik_no)            AS maskeli_tc,
    h.sigorta_turu,
    d.doktor_id,
    d.unvan || ' ' || d.ad || ' ' || d.soyad AS doktor_ad_soyad,
    b.bolum_id,
    b.bolum_adi,
    b.kat_no,
    d.muayene_ucreti
FROM randevular r
JOIN hastalar h  ON h.hasta_id = r.hasta_id
JOIN doktorlar d ON d.doktor_id = r.doktor_id
JOIN bolumler b  ON b.bolum_id = d.bolum_id
WHERE r.durum = 'PLANLANDI'
  AND (
      COALESCE(NULLIF(current_setting('role', true), 'none'), '') <> 'rol_doktor'
      OR NULLIF(current_setting('app.current_doktor_id', true), '') IS NULL
      OR r.doktor_id = NULLIF(current_setting('app.current_doktor_id', true), '')::INT
  );

-- VIEW 3: Bölüm Bazlı Doluluk, Tamamlanma Oranı ve Gelir Raporu
CREATE OR REPLACE VIEW vw_bolum_doluluk_ve_gelir AS
SELECT
    b.bolum_id,
    b.bolum_adi,
    b.kat_no,
    COUNT(DISTINCT d.doktor_id)                                              AS doktor_sayisi,
    COUNT(r.randevu_id)                                                      AS toplam_randevu,
    COUNT(r.randevu_id) FILTER (WHERE r.durum = 'TAMAMLANDI')                AS tamamlanan_randevu,
    COUNT(r.randevu_id) FILTER (WHERE r.durum = 'PLANLANDI')                 AS aktif_randevu,
    COUNT(r.randevu_id) FILTER (WHERE r.durum = 'IPTAL')                     AS iptal_randevu,
    ROUND(
        100.0 * COUNT(r.randevu_id) FILTER (WHERE r.durum = 'TAMAMLANDI')
        / NULLIF(COUNT(r.randevu_id), 0),
        1
    )                                                                        AS tamamlanma_orani_yuzde,
    COALESCE(SUM(f.toplam_tutar) FILTER (WHERE f.odeme_durumu <> 'IPTAL'), 0) AS brut_gelir,
    COALESCE(SUM(f.odenecek_tutar) FILTER (WHERE f.odeme_durumu = 'ODENDI'), 0) AS tahsil_edilen_gelir
FROM bolumler b
LEFT JOIN doktorlar d  ON d.bolum_id = b.bolum_id
LEFT JOIN randevular r ON r.doktor_id = d.doktor_id
LEFT JOIN faturalar f  ON f.randevu_id = r.randevu_id
GROUP BY b.bolum_id, b.bolum_adi, b.kat_no;

-- VIEW 4: Doktor İş Yükü ve Performans Görünümü
CREATE OR REPLACE VIEW vw_doktor_is_yuku AS
SELECT
    d.doktor_id,
    d.sicil_no,
    d.unvan || ' ' || d.ad || ' ' || d.soyad AS doktor_ad_soyad,
    b.bolum_adi,
    d.muayene_ucreti,
    COUNT(r.randevu_id)                                        AS toplam_randevu,
    COUNT(r.randevu_id) FILTER (WHERE r.durum = 'PLANLANDI')   AS bekleyen_randevu,
    COUNT(r.randevu_id) FILTER (WHERE r.durum = 'TAMAMLANDI')  AS tamamlanan_muayene,
    COALESCE(SUM(f.toplam_tutar) FILTER (WHERE f.odeme_durumu <> 'IPTAL'), 0) AS uretilen_ciro
FROM doktorlar d
JOIN bolumler b        ON b.bolum_id = d.bolum_id
LEFT JOIN randevular r ON r.doktor_id = d.doktor_id
LEFT JOIN faturalar f  ON f.randevu_id = r.randevu_id
GROUP BY d.doktor_id, d.sicil_no, d.unvan, d.ad, d.soyad, b.bolum_adi, d.muayene_ucreti;

-- VIEW 5: Kritik İlaç Stoğu Uyarı Görünümü
CREATE OR REPLACE VIEW vw_kritik_ilac_stogu AS
SELECT
    i.ilac_id,
    i.barkod,
    i.ilac_adi,
    i.etken_madde,
    i.recete_tipi,
    i.birim_fiyat,
    i.stok_miktari,
    i.kritik_esik,
    (i.kritik_esik - i.stok_miktari) AS eksik_miktar,
    COALESCE(SUM(rd.adet), 0)        AS toplam_recete_edilen
FROM ilaclar i
LEFT JOIN recete_detaylari rd ON rd.ilac_id = i.ilac_id
WHERE i.stok_miktari <= i.kritik_esik
GROUP BY i.ilac_id, i.barkod, i.ilac_adi, i.etken_madde, i.recete_tipi,
         i.birim_fiyat, i.stok_miktari, i.kritik_esik
ORDER BY i.stok_miktari ASC;

-- VIEW 6: Hasta Tıbbi ve Finansal Özet Görünümü (Maskeli + Doktor RLS uyumlu)
-- Doktor rolünde app.current_doktor_id ayarlıysa doktor yalnızca kendi hastalarını görür.
CREATE OR REPLACE VIEW vw_hasta_tibbi_ozet AS
SELECT
    h.hasta_id,
    fn_tc_maskele(h.tc_kimlik_no)        AS maskeli_tc,
    h.ad || ' ' || h.soyad               AS hasta_ad_soyad,
    fn_hasta_yas_hesapla(h.dogum_tarihi) AS yas,
    h.kan_grubu,
    h.sigorta_turu,
    COUNT(DISTINCT r.randevu_id)         AS toplam_ziyaret,
    MAX(r.randevu_tarihi)                AS son_randevu_tarihi,
    COUNT(DISTINCT rec.recete_id)        AS toplam_recete,
    COALESCE(SUM(f.odenecek_tutar) FILTER (WHERE f.odeme_durumu <> 'IPTAL'), 0) AS toplam_odeme
FROM hastalar h
LEFT JOIN randevular r  ON r.hasta_id = h.hasta_id
LEFT JOIN muayeneler m  ON m.randevu_id = r.randevu_id
LEFT JOIN receteler rec ON rec.muayene_id = m.muayene_id
LEFT JOIN faturalar f   ON f.randevu_id = r.randevu_id
WHERE (
    COALESCE(NULLIF(current_setting('role', true), 'none'), '') <> 'rol_doktor'
    OR NULLIF(current_setting('app.current_doktor_id', true), '') IS NULL
    OR EXISTS (
        SELECT 1
        FROM randevular r_doc
        WHERE r_doc.hasta_id = h.hasta_id
          AND r_doc.doktor_id = NULLIF(current_setting('app.current_doktor_id', true), '')::INT
    )
)
GROUP BY h.hasta_id, h.tc_kimlik_no, h.ad, h.soyad, h.dogum_tarihi, h.kan_grubu, h.sigorta_turu;

-- ============================================================================
-- MATERIALIZED VIEW (Performans Optimizasyonu İçin Ön-Hesaplanmış Rapor)
-- Standart VIEW her çağrıldığında 4 tabloyu baştan JOIN eder (~58-122 ms).
-- MATERIALIZED VIEW sonucu fiziksel olarak diskte saklar -> sorgusu ~0.02-0.07 ms!
-- Veri değiştikçe REFRESH MATERIALIZED VIEW ile güncellenir.
-- ============================================================================
CREATE MATERIALIZED VIEW IF NOT EXISTS mv_aylik_bolum_performans AS
SELECT
    date_trunc('month', r.randevu_tarihi)::DATE AS ay,
    b.bolum_id,
    b.bolum_adi,
    COUNT(r.randevu_id)                                                     AS randevu_sayisi,
    COUNT(r.randevu_id) FILTER (WHERE r.durum = 'TAMAMLANDI')               AS tamamlanan_sayisi,
    COALESCE(SUM(f.toplam_tutar) FILTER (WHERE f.odeme_durumu <> 'IPTAL'), 0) AS toplam_ciro,
    COALESCE(SUM(f.odenecek_tutar) FILTER (WHERE f.odeme_durumu = 'ODENDI'), 0) AS net_tahsilat
FROM randevular r
JOIN doktorlar d ON d.doktor_id = r.doktor_id
JOIN bolumler b  ON b.bolum_id = d.bolum_id
LEFT JOIN faturalar f ON f.randevu_id = r.randevu_id
GROUP BY date_trunc('month', r.randevu_tarihi)::DATE, b.bolum_id, b.bolum_adi
WITH DATA;

CREATE UNIQUE INDEX IF NOT EXISTS uq_mv_aylik_bolum ON mv_aylik_bolum_performans (ay, bolum_id);
