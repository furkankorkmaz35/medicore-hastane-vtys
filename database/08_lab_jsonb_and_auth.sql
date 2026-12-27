-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 08_lab_jsonb_and_auth.sql
-- İleri Seviye Eklemeler:
--   [Ahmet Alperen Aydoğdu | @MoonBorn0 - 242804012]:
--     1) 11. Varlık: tahliller (Yarı yapısal JSONB sonuçlar + GIN indeksi)
--     2) 12. Varlık: kullanicilar (pgcrypto bcrypt parola hashleme + UDF #7)
--   [Mehmet Uygun | @MehmetUygun0 - 242804009]:
--     3) Stored Procedure #4: sp_ilac_stok_ekle (Atomik stok girişi + denetim)
--     4) View #7: vw_kritik_tahlil_sonuclari
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

DROP VIEW IF EXISTS vw_kritik_tahlil_sonuclari CASCADE;
DROP TABLE IF EXISTS tahliller CASCADE;
DROP TABLE IF EXISTS kullanicilar CASCADE;

-- ============================================================================
-- 11. TAHLILLER (Yarı Yapısal JSONB + GIN İndeksli Laboratuvar Sonuçları)
-- ============================================================================
CREATE TABLE tahliller (
    tahlil_id       INT GENERATED ALWAYS AS IDENTITY,
    randevu_id      INT NOT NULL,
    tahlil_turu     VARCHAR(60) NOT NULL,
    sonuc_json      JSONB NOT NULL,
    kritik_bulgu    BOOLEAN NOT NULL DEFAULT FALSE,
    tahlil_tarihi   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_tahliller PRIMARY KEY (tahlil_id),
    CONSTRAINT fk_tahliller_randevu FOREIGN KEY (randevu_id)
        REFERENCES randevular (randevu_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT chk_tahliller_json_obj CHECK (jsonb_typeof(sonuc_json) = 'object')
);

-- jsonb_path_ops: JSON içindeki anahtar/değer (@>) aramaları için optimize edilmiş GIN indeks sınıfı
CREATE INDEX idx_tahliller_sonuc_gin ON tahliller USING GIN (sonuc_json jsonb_path_ops);
-- Sadece kritik bulgulu tahlilleri hızlandıran Partial Index
CREATE INDEX idx_tahliller_kritik ON tahliller (tahlil_tarihi DESC) WHERE kritik_bulgu = TRUE;

-- ============================================================================
-- 12. KULLANICILAR (Uygulama Oturumu + pgcrypto Bcrypt Hash)
-- ============================================================================
CREATE TABLE kullanicilar (
    kullanici_id     INT GENERATED ALWAYS AS IDENTITY,
    ad_soyad         VARCHAR(100) NOT NULL,
    email            VARCHAR(120) NOT NULL,
    parola_hash      TEXT NOT NULL,
    pg_rolu          VARCHAR(40) NOT NULL,
    doktor_id        INT REFERENCES doktorlar (doktor_id) ON DELETE SET NULL,
    aktif            BOOLEAN NOT NULL DEFAULT TRUE,
    olusturma_tarihi TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_kullanicilar PRIMARY KEY (kullanici_id),
    CONSTRAINT uq_kullanicilar_email UNIQUE (email),
    CONSTRAINT chk_kullanicilar_rol CHECK (
        pg_rolu IN ('rol_hastane_admin', 'rol_doktor', 'rol_sekreter', 'rol_analist')
    )
);

-- ============================================================================
-- UDF 7: pgcrypto ile Gerçek Parola Doğrulama Fonksiyonu
-- crypt(p_parola, k.parola_hash): Kullanıcının girdiği düz parolayı, veritabanındaki
-- bcrypt tuz (salt) değeriyle yeniden hashleyip birebir eşleşip eşleşmediğini kontrol eder.
-- ============================================================================
DROP FUNCTION IF EXISTS fn_kullanici_dogrula(VARCHAR, TEXT);
CREATE OR REPLACE FUNCTION fn_kullanici_dogrula(
    p_email  VARCHAR,
    p_parola TEXT
)
RETURNS TABLE (
    kullanici_id INT,
    ad_soyad     VARCHAR,
    email        VARCHAR,
    pg_rolu      VARCHAR,
    doktor_id    INT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
    SELECT k.kullanici_id, k.ad_soyad, k.email, k.pg_rolu, k.doktor_id
    FROM kullanicilar k
    WHERE lower(k.email) = lower(trim(p_email))
      AND k.aktif = TRUE
      AND k.parola_hash = crypt(p_parola, k.parola_hash)
    LIMIT 1;
$$;

-- ============================================================================
-- UDF 8: pgcrypto ile Yeni Kullanıcı Kaydı (Self-Registration)
-- Yeni hesap doğrudan 'kullanicilar' tablosuna bcrypt hash ile kaydedilir
-- ve 'denetim_loglari' tablosuna otomatik kayıt düşer.
-- ============================================================================
DROP FUNCTION IF EXISTS fn_kullanici_kayit(VARCHAR, VARCHAR, TEXT, VARCHAR, INT);
CREATE OR REPLACE FUNCTION fn_kullanici_kayit(
    p_ad_soyad  VARCHAR,
    p_email     VARCHAR,
    p_parola    TEXT,
    p_pg_rolu   VARCHAR DEFAULT 'rol_sekreter',
    p_doktor_id INT     DEFAULT NULL
)
RETURNS TABLE (
    kullanici_id INT,
    ad_soyad     VARCHAR,
    email        VARCHAR,
    pg_rolu      VARCHAR,
    doktor_id    INT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_clean_name  VARCHAR(100);
    v_clean_email VARCHAR(120);
    v_clean_role  VARCHAR(40);
    v_doktor_id   INT;
    v_new_id      INT;
BEGIN
    v_clean_name  := trim(COALESCE(p_ad_soyad, ''));
    v_clean_email := lower(trim(COALESCE(p_email, '')));
    v_clean_role  := trim(COALESCE(p_pg_rolu, 'rol_sekreter'));

    IF length(v_clean_name) < 2 THEN
        RAISE EXCEPTION 'Ad soyad en az 2 karakter olmalıdır.'
            USING ERRCODE = '22023';
    END IF;

    IF v_clean_email !~ '^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' THEN
        RAISE EXCEPTION 'Geçerli bir e-posta adresi giriniz.'
            USING ERRCODE = '22023';
    END IF;

    IF length(COALESCE(p_parola, '')) < 6 THEN
        RAISE EXCEPTION 'Şifre en az 6 karakter olmalıdır.'
            USING ERRCODE = '22023';
    END IF;

    -- Güvenlik: Açık kayıt ekranından doğrudan sistem yöneticisi (admin) hesabı açılamaz
    IF v_clean_role NOT IN ('rol_sekreter', 'rol_doktor', 'rol_analist') THEN
        RAISE EXCEPTION 'Kayıt için yalnızca sekreter, doktor veya analist rolü seçilebilir.'
            USING ERRCODE = '42501';
    END IF;

    IF v_clean_role = 'rol_doktor' THEN
        v_doktor_id := COALESCE(p_doktor_id, 1);
        IF NOT EXISTS (SELECT 1 FROM doktorlar d WHERE d.doktor_id = v_doktor_id AND d.aktif = TRUE) THEN
            RAISE EXCEPTION 'Seçilen doktor (ID: %) bulunamadı veya pasif.', v_doktor_id
                USING ERRCODE = '22023';
        END IF;
    ELSE
        v_doktor_id := NULL;
    END IF;

    INSERT INTO kullanicilar (ad_soyad, email, parola_hash, pg_rolu, doktor_id)
    VALUES (
        v_clean_name,
        v_clean_email,
        crypt(p_parola, gen_salt('bf')),
        v_clean_role,
        v_doktor_id
    )
    RETURNING kullanicilar.kullanici_id INTO v_new_id;

    INSERT INTO denetim_loglari (tablo_adi, islem_tipi, kayit_id, yapan_kullanici, aktif_rol, detay)
    VALUES (
        'kullanicilar',
        'INSERT',
        v_new_id,
        SESSION_USER,
        v_clean_role,
        format('Yeni kullanıcı kaydı oluşturuldu: %s (%s)', v_clean_email, v_clean_role)
    );

    RETURN QUERY
    SELECT k.kullanici_id, k.ad_soyad, k.email, k.pg_rolu, k.doktor_id
    FROM kullanicilar k
    WHERE k.kullanici_id = v_new_id;
END;
$$;

-- ============================================================================
-- SP 4: Eczane / Admin Atomik İlaç Stok Girişi + Denetim Kaydı
-- Sorumlu: Mehmet Uygun (@MehmetUygun0 - 242804009)
-- ============================================================================
CREATE OR REPLACE PROCEDURE sp_ilac_stok_ekle(
    IN    p_ilac_id     INT,
    IN    p_eklenecek   INT,
    IN    p_aciklama    TEXT DEFAULT 'Depo stok girişi',
    INOUT p_yeni_stok   INT  DEFAULT NULL
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_ilac_adi VARCHAR(120);
BEGIN
    IF p_eklenecek IS NULL OR p_eklenecek <= 0 THEN
        RAISE EXCEPTION 'Eklenecek stok miktarı pozitif olmalıdır.'
            USING ERRCODE = '22023';
    END IF;

    UPDATE ilaclar
    SET stok_miktari = stok_miktari + p_eklenecek
    WHERE ilac_id = p_ilac_id
    RETURNING ilac_adi, stok_miktari INTO v_ilac_adi, p_yeni_stok;

    IF v_ilac_adi IS NULL THEN
        RAISE EXCEPTION 'İlaç (ID: %) bulunamadı.', p_ilac_id
            USING ERRCODE = 'P0002';
    END IF;

    INSERT INTO denetim_loglari (tablo_adi, islem_tipi, kayit_id, yapan_kullanici, aktif_rol, detay)
    VALUES (
        'ilaclar',
        'UPDATE',
        p_ilac_id,
        SESSION_USER,
        COALESCE(NULLIF(current_setting('role', true), 'none'), CURRENT_USER),
        format('%s stoğuna +%s eklendi (Yeni stok: %s) — %s', v_ilac_adi, p_eklenecek, p_yeni_stok, COALESCE(p_aciklama, '-'))
    );
END;
$$;

-- ============================================================================
-- VIEW 7: Kritik Laboratuvar Tahlil Sonuçları (Maskeli + Doktor RLS uyumlu)
-- Doktor rolünde app.current_doktor_id ayarlıysa doktor yalnızca kendi hastalarının tahlillerini görür.
-- ============================================================================
CREATE OR REPLACE VIEW vw_kritik_tahlil_sonuclari AS
SELECT
    t.tahlil_id,
    t.randevu_id,
    t.tahlil_turu,
    t.sonuc_json,
    t.kritik_bulgu,
    t.tahlil_tarihi,
    h.ad || ' ' || h.soyad                   AS hasta_ad_soyad,
    fn_tc_maskele(h.tc_kimlik_no)            AS maskeli_tc,
    d.doktor_id,
    d.unvan || ' ' || d.ad || ' ' || d.soyad AS doktor_ad_soyad,
    b.bolum_adi
FROM tahliller t
JOIN randevular r ON r.randevu_id = t.randevu_id
JOIN hastalar h   ON h.hasta_id = r.hasta_id
JOIN doktorlar d  ON d.doktor_id = r.doktor_id
JOIN bolumler b   ON b.bolum_id = d.bolum_id
WHERE (
    COALESCE(NULLIF(current_setting('role', true), 'none'), '') <> 'rol_doktor'
    OR NULLIF(current_setting('app.current_doktor_id', true), '') IS NULL
    OR r.doktor_id = NULLIF(current_setting('app.current_doktor_id', true), '')::INT
)
ORDER BY t.tahlil_tarihi DESC;

-- ============================================================================
-- ÖRNEK KULLANICILAR (Şifre tüm demo hesaplar için: medicore123)
-- ============================================================================
INSERT INTO kullanicilar (ad_soyad, email, parola_hash, pg_rolu, doktor_id) VALUES
('Furkan Korkmaz (Sistem Yöneticisi)', 'admin@medicore.com',    crypt('medicore123', gen_salt('bf')), 'rol_hastane_admin', NULL),
('Prof. Dr. Selim Karahan',            'doktor@medicore.com',   crypt('medicore123', gen_salt('bf')), 'rol_doktor',        1),
('Ayşe Demir (Poliklinik Sekreteri)',  'sekreter@medicore.com', crypt('medicore123', gen_salt('bf')), 'rol_sekreter',      NULL),
('Veri Analisti (BI Raporlama)',       'analist@medicore.com',  crypt('medicore123', gen_salt('bf')), 'rol_analist',       NULL);

-- ============================================================================
-- ÖRNEK YARI YAPISAL JSONB TAHLİL KAYITLARI (2.000 Tahlil)
-- ============================================================================
INSERT INTO tahliller (randevu_id, tahlil_turu, sonuc_json, kritik_bulgu, tahlil_tarihi)
SELECT
    r.randevu_id,
    CASE (r.randevu_id % 4)
        WHEN 0 THEN 'Hemogram (Tam Kan Sayımı)'
        WHEN 1 THEN 'Biyokimya & Kan Şekeri Paneli'
        WHEN 2 THEN 'Kardiyak & Lipid Profili'
        ELSE 'Vital Bulgular & Alerji Paneli'
    END AS tahlil_turu,
    CASE (r.randevu_id % 4)
        WHEN 0 THEN jsonb_build_object(
            'hemoglobin_g_dL', round((10.5 + (r.randevu_id % 70) * 0.1)::numeric, 1),
            'wbc_10e3',        round((4.0  + (r.randevu_id % 95) * 0.1)::numeric, 1),
            'trombosit',       140 + (r.randevu_id % 260)
        )
        WHEN 1 THEN jsonb_build_object(
            'aclik_glukoz_mg_dL', 75 + (r.randevu_id % 145),
            'hba1c_yuzde',        round((4.8 + (r.randevu_id % 42) * 0.1)::numeric, 1),
            'kreatinin_mg_dL',    round((0.6 + (r.randevu_id % 12) * 0.1)::numeric, 2)
        )
        WHEN 2 THEN jsonb_build_object(
            'ldl_kolesterol', 80 + (r.randevu_id % 140),
            'hdl_kolesterol', 35 + (r.randevu_id % 35),
            'troponin_ng_L',  round((2.0 + (r.randevu_id % 45) * 0.5)::numeric, 1)
        )
        ELSE jsonb_build_object(
            'tansiyon',    (110 + (r.randevu_id % 55))::text || '/' || (70 + (r.randevu_id % 30))::text,
            'nabiz_bpm',   60 + (r.randevu_id % 55),
            'spo2_yuzde',  93 + (r.randevu_id % 7),
            'alerjiler',   CASE WHEN r.randevu_id % 5 = 0 THEN jsonb_build_array('Penisilin', 'Polen') ELSE jsonb_build_array('Bilinen yok') END
        )
    END AS sonuc_json,
    (r.randevu_id % 7 = 0) AS kritik_bulgu,
    r.randevu_tarihi + r.randevu_saati + INTERVAL '45 minutes'
FROM randevular r
WHERE r.durum = 'TAMAMLANDI'
ORDER BY r.randevu_id DESC
LIMIT 2000;

-- ============================================================================
-- YENİ NESNELER İÇİN RBAC YETKİLERİ
-- ============================================================================
REVOKE ALL ON tahliller, kullanicilar, vw_kritik_tahlil_sonuclari FROM PUBLIC;
REVOKE ALL ON PROCEDURE sp_ilac_stok_ekle(INT, INT, TEXT, INT) FROM PUBLIC;

GRANT ALL PRIVILEGES ON tahliller, kullanicilar, vw_kritik_tahlil_sonuclari TO rol_hastane_admin;
GRANT USAGE, SELECT ON SEQUENCE tahliller_tahlil_id_seq, kullanicilar_kullanici_id_seq TO rol_hastane_admin;
GRANT EXECUTE ON PROCEDURE sp_ilac_stok_ekle(INT, INT, TEXT, INT) TO rol_hastane_admin;

GRANT SELECT, INSERT ON tahliller TO rol_doktor;
GRANT USAGE, SELECT ON SEQUENCE tahliller_tahlil_id_seq TO rol_doktor;
GRANT SELECT ON vw_kritik_tahlil_sonuclari TO rol_doktor, rol_analist;

-- ROW-LEVEL SECURITY (RLS) — tahliller tablosu (Doktor yalnızca kendi hastalarının tahlillerini görür/ekler)
ALTER TABLE tahliller ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pol_tahliller_admin ON tahliller;
CREATE POLICY pol_tahliller_admin ON tahliller
    FOR ALL
    TO rol_hastane_admin
    USING (TRUE)
    WITH CHECK (TRUE);

DROP POLICY IF EXISTS pol_tahliller_doktor ON tahliller;
CREATE POLICY pol_tahliller_doktor ON tahliller
    FOR ALL
    TO rol_doktor
    USING (
        NULLIF(current_setting('app.current_doktor_id', true), '') IS NULL
        OR EXISTS (
            SELECT 1
            FROM randevular r
            WHERE r.randevu_id = tahliller.randevu_id
              AND r.doktor_id = NULLIF(current_setting('app.current_doktor_id', true), '')::INT
        )
    )
    WITH CHECK (
        NULLIF(current_setting('app.current_doktor_id', true), '') IS NULL
        OR EXISTS (
            SELECT 1
            FROM randevular r
            WHERE r.randevu_id = tahliller.randevu_id
              AND r.doktor_id = NULLIF(current_setting('app.current_doktor_id', true), '')::INT
        )
    );

GRANT EXECUTE ON FUNCTION fn_kullanici_dogrula(VARCHAR, TEXT) TO rol_hastane_admin, rol_doktor, rol_sekreter, rol_analist;
GRANT EXECUTE ON FUNCTION fn_kullanici_kayit(VARCHAR, VARCHAR, TEXT, VARCHAR, INT) TO rol_hastane_admin, rol_doktor, rol_sekreter, rol_analist;

ANALYZE tahliller;
ANALYZE kullanicilar;
