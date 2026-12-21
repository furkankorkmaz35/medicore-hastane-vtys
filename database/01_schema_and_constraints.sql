-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 01_schema_and_constraints.sql
-- Sorumlu: Furkan Korkmaz (@furkankorkmaz35 - 2528002008) | Issue #2
-- 10 Normalize Varlık (3NF/BCNF), Anahtarlar, 6 Farklı Türde 20+ Constraint,
-- Bütünlük Trigger'ları ve Denetim Kaydı (Audit Log)
-- ============================================================================

-- Trigram arama indeksi (ILIKE '%kelime%') için PostgreSQL resmi eklentisi
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Yeniden çalıştırılabilirlik için temiz kurulum
DROP MATERIALIZED VIEW IF EXISTS mv_aylik_bolum_performans CASCADE;
DROP TABLE IF EXISTS denetim_loglari CASCADE;
DROP TABLE IF EXISTS faturalar CASCADE;
DROP TABLE IF EXISTS recete_detaylari CASCADE;
DROP TABLE IF EXISTS receteler CASCADE;
DROP TABLE IF EXISTS ilaclar CASCADE;
DROP TABLE IF EXISTS muayeneler CASCADE;
DROP TABLE IF EXISTS randevular CASCADE;
DROP TABLE IF EXISTS hastalar CASCADE;
DROP TABLE IF EXISTS doktorlar CASCADE;
DROP TABLE IF EXISTS bolumler CASCADE;

-- ============================================================================
-- 1. BOLUMLER (Poliklinikler)
-- 3NF NORMALİZASYON: Bölüm adı ve kat bilgisi doktorlar tablosunda tekrar
-- edilmez; geçişli bağımlılığı (doktor -> bölüm -> kat) önlemek için ayrıldı.
-- ============================================================================
CREATE TABLE bolumler (
    bolum_id        INT GENERATED ALWAYS AS IDENTITY, -- Otomatik artan birincil anahtar (PostgreSQL modern standart)
    bolum_adi       VARCHAR(100) NOT NULL,            -- Zorunlu alan (NOT NULL kısıtı)
    kat_no          SMALLINT NOT NULL DEFAULT 1,      -- Varsayılan değer (DEFAULT kısıtı)
    telefon         VARCHAR(15) NOT NULL,
    aktif           BOOLEAN NOT NULL DEFAULT TRUE,

    CONSTRAINT pk_bolumler PRIMARY KEY (bolum_id),               -- PRIMARY KEY kısıtı
    CONSTRAINT uq_bolumler_adi UNIQUE (bolum_adi),               -- Aynı isimde 2 bölüm açılamaz (UNIQUE)
    CONSTRAINT chk_bolumler_kat CHECK (kat_no BETWEEN -2 AND 20) -- Mantıksız kat numarası engeli (CHECK)
);

-- ============================================================================
-- 2. DOKTORLAR
-- ============================================================================
CREATE TABLE doktorlar (
    doktor_id           INT GENERATED ALWAYS AS IDENTITY,
    bolum_id            INT NOT NULL,
    sicil_no            VARCHAR(20) NOT NULL,
    unvan               VARCHAR(30) NOT NULL DEFAULT 'Uzm. Dr.',
    ad                  VARCHAR(60) NOT NULL,
    soyad               VARCHAR(60) NOT NULL,
    telefon             VARCHAR(15) NOT NULL,
    email               VARCHAR(120) NOT NULL,
    muayene_ucreti      NUMERIC(10, 2) NOT NULL DEFAULT 750.00,
    aktif               BOOLEAN NOT NULL DEFAULT TRUE,
    ise_baslama_tarihi  DATE NOT NULL DEFAULT CURRENT_DATE,

    CONSTRAINT pk_doktorlar PRIMARY KEY (doktor_id),
    CONSTRAINT fk_doktorlar_bolum FOREIGN KEY (bolum_id)
        REFERENCES bolumler (bolum_id)
        ON DELETE RESTRICT -- İçinde doktor bulunan bir poliklinik yanlışlıkla silinemez
        ON UPDATE CASCADE, -- Bölüm ID değişirse doktor tablosunda da otomatik güncellenir
    CONSTRAINT uq_doktorlar_sicil UNIQUE (sicil_no),
    CONSTRAINT uq_doktorlar_email UNIQUE (email),
    CONSTRAINT chk_doktorlar_ucret CHECK (muayene_ucreti > 0),
    CONSTRAINT chk_doktorlar_unvan CHECK (
        unvan IN ('Pratisyen Dr.', 'Uzm. Dr.', 'Op. Dr.', 'Doç. Dr.', 'Prof. Dr.')
    )
);

-- ============================================================================
-- 3. HASTALAR
-- ============================================================================
CREATE TABLE hastalar (
    hasta_id        INT GENERATED ALWAYS AS IDENTITY,
    tc_kimlik_no    CHAR(11) NOT NULL,
    ad              VARCHAR(60) NOT NULL,
    soyad           VARCHAR(60) NOT NULL,
    dogum_tarihi    DATE NOT NULL,
    cinsiyet        CHAR(1) NOT NULL,
    kan_grubu       VARCHAR(5) NOT NULL DEFAULT '0+',
    telefon         VARCHAR(15) NOT NULL,
    email           VARCHAR(120),
    adres           TEXT,
    sigorta_turu    VARCHAR(10) NOT NULL DEFAULT 'SGK',
    kayit_tarihi    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_hastalar PRIMARY KEY (hasta_id),
    CONSTRAINT uq_hastalar_tc UNIQUE (tc_kimlik_no),                       -- Aynı TC ile çift kayıt engeli
    CONSTRAINT chk_hastalar_tc_format CHECK (tc_kimlik_no ~ '^[1-9][0-9]{10}$'), -- Regex: 0 ile başlayamaz, tam 11 rakam
    CONSTRAINT chk_hastalar_cinsiyet CHECK (cinsiyet IN ('E', 'K', 'D')),  -- Sadece geçerli cinsiyet kodları
    CONSTRAINT chk_hastalar_kan_grubu CHECK (
        kan_grubu IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-')
    ),
    CONSTRAINT chk_hastalar_sigorta CHECK (sigorta_turu IN ('SGK', 'OZEL', 'YOK')), -- UDF indirim hesabıyla uyumlu
    CONSTRAINT chk_hastalar_dogum CHECK (
        dogum_tarihi >= DATE '1900-01-01' AND dogum_tarihi <= CURRENT_DATE -- Gelecek tarihli doğum engeli
    )
);

-- ============================================================================
-- 4. RANDEVULAR
-- ============================================================================
CREATE TABLE randevular (
    randevu_id          INT GENERATED ALWAYS AS IDENTITY,
    hasta_id            INT NOT NULL,
    doktor_id           INT NOT NULL,
    randevu_tarihi      DATE NOT NULL,
    randevu_saati       TIME NOT NULL,
    durum               VARCHAR(15) NOT NULL DEFAULT 'PLANLANDI',
    sikayet             TEXT,
    olusturulma_tarihi  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_randevular PRIMARY KEY (randevu_id),
    CONSTRAINT fk_randevular_hasta FOREIGN KEY (hasta_id)
        REFERENCES hastalar (hasta_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT fk_randevular_doktor FOREIGN KEY (doktor_id)
        REFERENCES doktorlar (doktor_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT chk_randevular_durum CHECK (
        durum IN ('PLANLANDI', 'TAMAMLANDI', 'IPTAL', 'GELMEDI')
    ),
    CONSTRAINT chk_randevular_saat CHECK (
        randevu_saati BETWEEN TIME '08:00:00' AND TIME '17:30:00'
    )
);

-- PARTIAL UNIQUE INDEX (Kısmi Tekillik İndeksi):
-- Normal UNIQUE kullansaydık iptal edilen bir saat tekrar alınamazdı.
-- WHERE durum <> 'IPTAL' sayesinde aktif randevularda çifte kayıt engellenir,
-- ancak randevu iptal edilince aynı doktorun o saati yeni hastaya açılır.
CREATE UNIQUE INDEX uq_randevu_doktor_slot_aktif
    ON randevular (doktor_id, randevu_tarihi, randevu_saati)
    WHERE durum <> 'IPTAL';

-- ============================================================================
-- 5. MUAYENELER (Randevular ile 1:1 ilişki)
-- ============================================================================
CREATE TABLE muayeneler (
    muayene_id      INT GENERATED ALWAYS AS IDENTITY,
    randevu_id      INT NOT NULL,
    tani_kodu       VARCHAR(15) NOT NULL,
    tani_aciklama   TEXT NOT NULL,
    doktor_notu     TEXT,
    muayene_tarihi  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_muayeneler PRIMARY KEY (muayene_id),
    CONSTRAINT fk_muayeneler_randevu FOREIGN KEY (randevu_id)
        REFERENCES randevular (randevu_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT uq_muayeneler_randevu UNIQUE (randevu_id)
);

-- ============================================================================
-- 6. ILACLAR
-- ============================================================================
CREATE TABLE ilaclar (
    ilac_id         INT GENERATED ALWAYS AS IDENTITY,
    barkod          VARCHAR(20) NOT NULL,
    ilac_adi        VARCHAR(120) NOT NULL,
    etken_madde     VARCHAR(120) NOT NULL,
    birim_fiyat     NUMERIC(10, 2) NOT NULL,
    stok_miktari    INT NOT NULL DEFAULT 0,
    kritik_esik     INT NOT NULL DEFAULT 25,
    recete_tipi     VARCHAR(15) NOT NULL DEFAULT 'NORMAL',

    CONSTRAINT pk_ilaclar PRIMARY KEY (ilac_id),
    CONSTRAINT uq_ilaclar_barkod UNIQUE (barkod),
    CONSTRAINT chk_ilaclar_fiyat CHECK (birim_fiyat > 0),
    CONSTRAINT chk_ilaclar_stok CHECK (stok_miktari >= 0),
    CONSTRAINT chk_ilaclar_kritik_esik CHECK (kritik_esik >= 0),
    CONSTRAINT chk_ilaclar_recete_tipi CHECK (
        recete_tipi IN ('NORMAL', 'KIRMIZI', 'YESIL', 'MOR')
    )
);

-- ============================================================================
-- 7. RECETELER (Muayeneler ile 1:1 ilişki)
-- ============================================================================
CREATE TABLE receteler (
    recete_id       INT GENERATED ALWAYS AS IDENTITY,
    muayene_id      INT NOT NULL,
    recete_kodu     VARCHAR(25) NOT NULL,
    tarih           DATE NOT NULL DEFAULT CURRENT_DATE,
    gecerlilik_gun  SMALLINT NOT NULL DEFAULT 4,

    CONSTRAINT pk_receteler PRIMARY KEY (recete_id),
    CONSTRAINT fk_receteler_muayene FOREIGN KEY (muayene_id)
        REFERENCES muayeneler (muayene_id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,
    CONSTRAINT uq_receteler_muayene UNIQUE (muayene_id),
    CONSTRAINT uq_receteler_kod UNIQUE (recete_kodu),
    CONSTRAINT chk_receteler_gecerlilik CHECK (gecerlilik_gun BETWEEN 1 AND 30)
);

-- ============================================================================
-- 8. RECETE_DETAYLARI (Reçeteler ve İlaçlar arasında M:N bağlantı tablosu)
-- 1NF & 2NF: Bir reçetede birden çok ilaç olabileceği için ayrı tabloya alındı.
-- İlacın adı/fiyatı ilaclar tablosunda, sadece reçeteye özel dozaj/adet burada.
-- ============================================================================
CREATE TABLE recete_detaylari (
    recete_id           INT NOT NULL,
    ilac_id             INT NOT NULL,
    dozaj               VARCHAR(80) NOT NULL,
    kullanim_suresi_gun SMALLINT NOT NULL DEFAULT 7,
    adet                SMALLINT NOT NULL DEFAULT 1,

    CONSTRAINT pk_recete_detaylari PRIMARY KEY (recete_id, ilac_id), -- Bileşik (Composite) PK
    CONSTRAINT fk_recete_detay_recete FOREIGN KEY (recete_id)
        REFERENCES receteler (recete_id)
        ON DELETE CASCADE  -- Reçete silinirse altındaki ilaç satırları da yetim kalmaz, silinir
        ON UPDATE CASCADE,
    CONSTRAINT fk_recete_detay_ilac FOREIGN KEY (ilac_id)
        REFERENCES ilaclar (ilac_id)
        ON DELETE RESTRICT -- Daha önce reçete edilmiş bir ilaç katalogdan silinemez
        ON UPDATE CASCADE,
    CONSTRAINT chk_recete_detay_adet CHECK (adet > 0 AND adet <= 20),
    CONSTRAINT chk_recete_detay_sure CHECK (kullanim_suresi_gun BETWEEN 1 AND 180)
);

-- ============================================================================
-- 9. FATURALAR (Randevular ile 1:1 ilişki)
-- ============================================================================
CREATE TABLE faturalar (
    fatura_id           INT GENERATED ALWAYS AS IDENTITY,
    randevu_id          INT NOT NULL,
    toplam_tutar        NUMERIC(10, 2) NOT NULL,
    sigorta_indirim     NUMERIC(10, 2) NOT NULL DEFAULT 0.00,
    odenecek_tutar      NUMERIC(10, 2) NOT NULL,
    odeme_durumu        VARCHAR(15) NOT NULL DEFAULT 'ODENMEDI',
    odeme_tarihi        TIMESTAMP,
    olusturulma_tarihi  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT pk_faturalar PRIMARY KEY (fatura_id),
    CONSTRAINT fk_faturalar_randevu FOREIGN KEY (randevu_id)
        REFERENCES randevular (randevu_id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE,
    CONSTRAINT uq_faturalar_randevu UNIQUE (randevu_id),
    CONSTRAINT chk_faturalar_tutarlar CHECK (
        toplam_tutar >= 0 AND sigorta_indirim >= 0 AND odenecek_tutar >= 0
    ),
    CONSTRAINT chk_faturalar_indirim CHECK (sigorta_indirim <= toplam_tutar),
    CONSTRAINT chk_faturalar_durum CHECK (
        odeme_durumu IN ('ODENMEDI', 'ODENDI', 'IPTAL')
    )
);

-- ============================================================================
-- 10. DENETIM_LOGLARI (Audit Trail)
-- ============================================================================
CREATE TABLE denetim_loglari (
    log_id          BIGINT GENERATED ALWAYS AS IDENTITY,
    tablo_adi       VARCHAR(50) NOT NULL,
    islem_tipi      VARCHAR(15) NOT NULL,
    kayit_id        INT,
    yapan_kullanici VARCHAR(80) NOT NULL DEFAULT SESSION_USER,
    aktif_rol       VARCHAR(80) NOT NULL DEFAULT CURRENT_USER,
    islem_zamani    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    detay           TEXT,

    CONSTRAINT pk_denetim_loglari PRIMARY KEY (log_id),
    CONSTRAINT chk_denetim_islem CHECK (islem_tipi IN ('INSERT', 'UPDATE', 'DELETE'))
);

-- ============================================================================
-- DENETİM KAYDI TRIGGER FONKSİYONU (Audit Trail)
-- SECURITY DEFINER: Sekreter/Doktor denetim_loglari tablosuna doğrudan yazamaz,
-- ancak trigger bu fonksiyonu tablo sahibi yetkisiyle çalıştırıp logu yazar.
-- current_setting('role', true): Hangi RBAC rolünün işlem yaptığını yakalar.
-- ============================================================================
CREATE OR REPLACE FUNCTION fn_denetim_kaydi_yaz()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_kayit_id INT;
    v_detay    TEXT;
BEGIN
    IF TG_TABLE_NAME = 'randevular' THEN
        v_kayit_id := COALESCE(NEW.randevu_id, OLD.randevu_id);
        IF TG_OP = 'INSERT' THEN
            v_detay := format('Yeni randevu: Hasta=%s, Doktor=%s, Tarih=%s %s',
                              NEW.hasta_id, NEW.doktor_id, NEW.randevu_tarihi, NEW.randevu_saati);
        ELSIF TG_OP = 'UPDATE' THEN
            v_detay := format('Randevu güncellendi: Durum %s -> %s', OLD.durum, NEW.durum);
        ELSE
            v_detay := format('Randevu silindi: ID=%s', OLD.randevu_id);
        END IF;
    ELSIF TG_TABLE_NAME = 'faturalar' THEN
        v_kayit_id := COALESCE(NEW.fatura_id, OLD.fatura_id);
        IF TG_OP = 'INSERT' THEN
            v_detay := format('Fatura kesildi: Randevu=%s, Ödenecek=%s TL', NEW.randevu_id, NEW.odenecek_tutar);
        ELSIF TG_OP = 'UPDATE' THEN
            v_detay := format('Fatura durumu: %s -> %s', OLD.odeme_durumu, NEW.odeme_durumu);
        ELSE
            v_detay := format('Fatura silindi: ID=%s', OLD.fatura_id);
        END IF;
    END IF;

    INSERT INTO denetim_loglari (tablo_adi, islem_tipi, kayit_id, yapan_kullanici, aktif_rol, detay)
    VALUES (
        TG_TABLE_NAME,
        TG_OP,
        v_kayit_id,
        SESSION_USER,
        COALESCE(NULLIF(current_setting('role', true), 'none'), CURRENT_USER),
        v_detay
    );

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_randevular_denetim
    AFTER INSERT OR UPDATE OR DELETE ON randevular
    FOR EACH ROW EXECUTE FUNCTION fn_denetim_kaydi_yaz();

CREATE TRIGGER trg_faturalar_denetim
    AFTER INSERT OR UPDATE OR DELETE ON faturalar
    FOR EACH ROW EXECUTE FUNCTION fn_denetim_kaydi_yaz();
