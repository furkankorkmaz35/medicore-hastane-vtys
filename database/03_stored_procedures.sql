-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 03_stored_procedures.sql | Issue #6
-- Sorumlu: Mehmet Uygun (@MehmetUygun0 - 242804009)
-- 3 Atomik Stored Procedure (İster: En az 2 adet -> 3 adet)
-- ============================================================================

-- ============================================================================
-- SP 1: Yeni Randevu Oluşturma (Çakışma, doktor aktifliği ve hasta doğrulamalı)
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_randevu_olustur(
    IN    p_hasta_id   INT,
    IN    p_doktor_id  INT,
    IN    p_tarih      DATE,
    IN    p_saat       TIME,
    IN    p_sikayet    TEXT DEFAULT NULL,
    INOUT p_randevu_id INT  DEFAULT NULL
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_doktor_aktif BOOLEAN;
    v_hasta_var    BOOLEAN;
    v_cakisma      BOOLEAN;
BEGIN
    -- 0. Geçmiş tarih veya bugünün geçmiş saati kontrolü
    IF p_tarih < CURRENT_DATE
       OR (p_tarih = CURRENT_DATE AND p_saat < LOCALTIME) THEN
        RAISE EXCEPTION 'Geçmiş bir tarih veya saate (% %) randevu oluşturulamaz.', p_tarih, p_saat
            USING ERRCODE = '22023';
    END IF;

    -- 1. Hasta kontrolü
    SELECT EXISTS(SELECT 1 FROM hastalar WHERE hasta_id = p_hasta_id)
    INTO v_hasta_var;
    IF NOT v_hasta_var THEN
        RAISE EXCEPTION 'Belirtilen hasta (ID: %) bulunamadı.', p_hasta_id
            USING ERRCODE = 'P0002';
    END IF;

    -- 2. Doktor kontrolü
    SELECT aktif INTO v_doktor_aktif
    FROM doktorlar
    WHERE doktor_id = p_doktor_id;

    IF v_doktor_aktif IS NULL THEN
        RAISE EXCEPTION 'Belirtilen doktor (ID: %) bulunamadı.', p_doktor_id
            USING ERRCODE = 'P0002';
    ELSIF NOT v_doktor_aktif THEN
        RAISE EXCEPTION 'Seçilen doktor şu anda aktif görevde değil.'
            USING ERRCODE = 'P0001';
    END IF;

    -- 3. Hasta aynı gün ve saatte başka doktordan randevu almış mı?
    SELECT EXISTS(
        SELECT 1
        FROM randevular
        WHERE hasta_id = p_hasta_id
          AND randevu_tarihi = p_tarih
          AND randevu_saati = p_saat
          AND durum <> 'IPTAL'
    ) INTO v_cakisma;

    IF v_cakisma THEN
        RAISE EXCEPTION 'Hastanın % tarih % saatinde başka bir aktif randevusu mevcut.', p_tarih, p_saat
            USING ERRCODE = '23505';
    END IF;

    -- 4. Randevuyu ekle (Doktor slot çakışmasını partial unique index de korur)
    INSERT INTO randevular (hasta_id, doktor_id, randevu_tarihi, randevu_saati, durum, sikayet)
    VALUES (p_hasta_id, p_doktor_id, p_tarih, p_saat, 'PLANLANDI', p_sikayet)
    RETURNING randevu_id INTO p_randevu_id;
END;
$$;

-- ============================================================================
-- SP 2: Muayene Tamamlama + Reçete Düzenleme + İlaç Stok Düşme + Faturalama
-- Tek bir ATOMİK işlemde 5 tabloyu tutarlı biçimde günceller:
--   1) randevular (durum -> TAMAMLANDI)
--   2) muayeneler (tanı & doktor notu eklenir)
--   3) receteler + recete_detaylari (ilaç seçildiyse reçete kesilir)
--   4) ilaclar (stok düşülür; stok yetersizse EXCEPTION atılır ve TÜM işlem rollback olur!)
--   5) faturalar (UDF ile sigorta indirimi hesaplanıp fatura kesilir)
-- FOR UPDATE: İki doktor aynı anda son ilacı yazarsa yarış durumunu (race condition) engeller.
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_muayene_tamamla_ve_faturala(
    IN    p_randevu_id     INT,
    IN    p_tani_kodu      VARCHAR,
    IN    p_tani_aciklama  TEXT,
    IN    p_doktor_notu    TEXT     DEFAULT NULL,
    IN    p_ilac_id        INT      DEFAULT NULL,
    IN    p_dozaj          VARCHAR  DEFAULT 'Günde 2x1 tok karnına',
    IN    p_sure_gun       SMALLINT DEFAULT 7,
    IN    p_adet           SMALLINT DEFAULT 1,
    INOUT p_fatura_id      INT      DEFAULT NULL,
    INOUT p_odenecek_tutar NUMERIC  DEFAULT NULL
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_durum          VARCHAR(15);
    v_hasta_id       INT;
    v_doktor_id      INT;
    v_sigorta_turu   VARCHAR(10);
    v_muayene_ucreti NUMERIC(10, 2);
    v_ilac_fiyat     NUMERIC(10, 2) := 0.00;
    v_ilac_stok      INT;
    v_muayene_id     INT;
    v_recete_id      INT;
    v_recete_kodu    VARCHAR(25);
    v_toplam_tutar   NUMERIC(10, 2);
    v_indirim        NUMERIC(10, 2);
BEGIN
    -- 1. Randevuyu satır bazlı kilitleyerek (FOR UPDATE) oku
    SELECT r.durum, r.hasta_id, r.doktor_id, h.sigorta_turu, d.muayene_ucreti
    INTO v_durum, v_hasta_id, v_doktor_id, v_sigorta_turu, v_muayene_ucreti
    FROM randevular r
    JOIN hastalar h  ON h.hasta_id = r.hasta_id
    JOIN doktorlar d ON d.doktor_id = r.doktor_id
    WHERE r.randevu_id = p_randevu_id
    FOR UPDATE OF r;

    IF v_durum IS NULL THEN
        RAISE EXCEPTION 'Randevu (ID: %) bulunamadı.', p_randevu_id
            USING ERRCODE = 'P0002';
    ELSIF COALESCE(NULLIF(current_setting('role', true), 'none'), '') = 'rol_doktor'
          AND NULLIF(current_setting('app.current_doktor_id', true), '') IS NOT NULL
          AND v_doktor_id <> current_setting('app.current_doktor_id', true)::INT THEN
        RAISE EXCEPTION 'Yetki ihlali: Doktor yalnızca kendi randevusunu tamamlayabilir (Randevu doktoru: %, Aktif doktor: %).',
            v_doktor_id, current_setting('app.current_doktor_id', true)
            USING ERRCODE = '42501';
    ELSIF v_durum <> 'PLANLANDI' THEN
        RAISE EXCEPTION 'Sadece PLANLANDI durumundaki randevular tamamlanabilir (Mevcut durum: %).', v_durum
            USING ERRCODE = 'P0001';
    END IF;

    -- 2. Randevu durumunu TAMAMLANDI yap
    UPDATE randevular
    SET durum = 'TAMAMLANDI'
    WHERE randevu_id = p_randevu_id;

    -- 3. Muayene kaydı oluştur
    INSERT INTO muayeneler (randevu_id, tani_kodu, tani_aciklama, doktor_notu)
    VALUES (p_randevu_id, p_tani_kodu, p_tani_aciklama, p_doktor_notu)
    RETURNING muayene_id INTO v_muayene_id;

    -- 4. İlaç seçildiyse stok kontrolü yap, reçete kes ve stoğu düş
    IF p_ilac_id IS NOT NULL THEN
        SELECT birim_fiyat, stok_miktari
        INTO v_ilac_fiyat, v_ilac_stok
        FROM ilaclar
        WHERE ilac_id = p_ilac_id
        FOR UPDATE;

        IF v_ilac_fiyat IS NULL THEN
            RAISE EXCEPTION 'Seçilen ilaç (ID: %) bulunamadı.', p_ilac_id
                USING ERRCODE = 'P0002';
        ELSIF v_ilac_stok < p_adet THEN
            RAISE EXCEPTION 'Yetersiz ilaç stoğu! Mevcut: %, İstenen: %', v_ilac_stok, p_adet
                USING ERRCODE = 'P0001';
        END IF;

        v_recete_kodu := 'RX-' || to_char(CURRENT_DATE, 'YYYYMMDD') || '-' || lpad(v_muayene_id::TEXT, 6, '0');

        INSERT INTO receteler (muayene_id, recete_kodu, tarih, gecerlilik_gun)
        VALUES (v_muayene_id, v_recete_kodu, CURRENT_DATE, 4)
        RETURNING recete_id INTO v_recete_id;

        INSERT INTO recete_detaylari (recete_id, ilac_id, dozaj, kullanim_suresi_gun, adet)
        VALUES (v_recete_id, p_ilac_id, COALESCE(p_dozaj, 'Günde 2x1'), COALESCE(p_sure_gun, 7), COALESCE(p_adet, 1));

        UPDATE ilaclar
        SET stok_miktari = stok_miktari - COALESCE(p_adet, 1)
        WHERE ilac_id = p_ilac_id;

        v_ilac_fiyat := v_ilac_fiyat * COALESCE(p_adet, 1);
    END IF;

    -- 5. UDF ile sigorta indirimi hesapla ve fatura oluştur
    v_toplam_tutar   := v_muayene_ucreti + COALESCE(v_ilac_fiyat, 0.00);
    v_indirim        := fn_sigorta_indirim_hesapla(v_toplam_tutar, v_sigorta_turu);
    p_odenecek_tutar := GREATEST(v_toplam_tutar - v_indirim, 0.00);

    INSERT INTO faturalar (randevu_id, toplam_tutar, sigorta_indirim, odenecek_tutar, odeme_durumu)
    VALUES (p_randevu_id, v_toplam_tutar, v_indirim, p_odenecek_tutar, 'ODENMEDI')
    RETURNING fatura_id INTO p_fatura_id;
END;
$$;

-- ============================================================================
-- SP 3: Randevu İptal Etme (İş kuralı kontrolü + fatura iptali + denetim kaydı)
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_randevu_iptal_et(
    IN p_randevu_id   INT,
    IN p_iptal_nedeni TEXT DEFAULT 'Hasta talebi'
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_durum VARCHAR(15);
BEGIN
    SELECT durum INTO v_durum
    FROM randevular
    WHERE randevu_id = p_randevu_id
    FOR UPDATE;

    IF v_durum IS NULL THEN
        RAISE EXCEPTION 'Randevu (ID: %) bulunamadı.', p_randevu_id
            USING ERRCODE = 'P0002';
    ELSIF v_durum = 'TAMAMLANDI' THEN
        RAISE EXCEPTION 'Tamamlanmış bir randevu iptal edilemez.'
            USING ERRCODE = 'P0001';
    ELSIF v_durum = 'IPTAL' THEN
        RAISE EXCEPTION 'Bu randevu zaten iptal edilmiş.'
            USING ERRCODE = 'P0001';
    END IF;

    UPDATE randevular
    SET durum = 'IPTAL',
        sikayet = COALESCE(sikayet, '') || ' [İptal Nedeni: ' || COALESCE(p_iptal_nedeni, '-') || ']'
    WHERE randevu_id = p_randevu_id;

    UPDATE faturalar
    SET odeme_durumu = 'IPTAL'
    WHERE randevu_id = p_randevu_id
      AND odeme_durumu = 'ODENMEDI';
END;
$$;
