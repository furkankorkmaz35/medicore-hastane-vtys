-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 04_roles_security_masking.sql
-- Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012) | Issue #7
-- RBAC (4 rol), GRANT/REVOKE matrisi, kolon bazlı yetki, dinamik veri maskeleme
-- görünümü ve Row Level Security (muayeneler)
-- Not: Kurulum sırası 01 -> 02 -> 03 -> 04 -> 05 (seed). Bu script tekrar tekrar
-- çalıştırılabilir (roller kalıcıdır, politikalar/görünüm yeniden kurulur).
-- ============================================================================

-- ============================================================================
-- 1. ROLLER (NOLOGIN; backend postgres ile bağlanıp SET LOCAL ROLE yapar)
-- ============================================================================
DO $$
DECLARE
    v_rol TEXT;
BEGIN
    FOREACH v_rol IN ARRAY ARRAY['rol_hastane_admin', 'rol_doktor', 'rol_sekreter', 'rol_analist']
    LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = v_rol) THEN
            EXECUTE format('CREATE ROLE %I NOLOGIN', v_rol);
        END IF;
    END LOOP;
END
$$;

-- ============================================================================
-- 2. TEMİZ BAŞLANGIÇ: önce her şeyi geri al, sonra matrisi uygula (en az yetki)
-- ============================================================================
REVOKE ALL ON ALL TABLES    IN SCHEMA public FROM PUBLIC, rol_hastane_admin, rol_doktor, rol_sekreter, rol_analist;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC, rol_hastane_admin, rol_doktor, rol_sekreter, rol_analist;

GRANT USAGE ON SCHEMA public TO rol_hastane_admin, rol_doktor, rol_sekreter, rol_analist;

-- ============================================================================
-- 3. GRANT MATRİSİ
-- ============================================================================

-- 3.1 rol_hastane_admin: tam yetki
GRANT ALL ON ALL TABLES    IN SCHEMA public TO rol_hastane_admin;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO rol_hastane_admin;

-- 3.2 rol_doktor: klinik veriye erişir, fatura ve denetim logu göremez
GRANT SELECT ON bolumler, doktorlar, hastalar, randevular, ilaclar TO rol_doktor;
GRANT SELECT, INSERT, UPDATE ON muayeneler, receteler, recete_detaylari TO rol_doktor;
GRANT UPDATE (durum) ON randevular TO rol_doktor;

-- 3.3 rol_sekreter: randevu/fatura işlemleri; hasta kişisel verisi ham okunamaz
GRANT SELECT ON bolumler, doktorlar, ilaclar TO rol_sekreter;
GRANT SELECT, INSERT, UPDATE ON randevular, faturalar TO rol_sekreter;
GRANT INSERT ON hastalar TO rol_sekreter;
-- Kolon bazlı SELECT: kişisel olmayan alanlar (POST /patients RETURNING için gerekli)
GRANT SELECT (hasta_id, ad, soyad, sigorta_turu, kayit_tarihi) ON hastalar TO rol_sekreter;

-- 3.4 rol_analist: salt okunur raporlama
GRANT SELECT ON bolumler, ilaclar, randevular, faturalar TO rol_analist;
-- Doktorlarda iletişim bilgisi (telefon, email) hariç
GRANT SELECT (doktor_id, bolum_id, sicil_no, unvan, ad, soyad, muayene_ucreti, aktif, ise_baslama_tarihi)
    ON doktorlar TO rol_analist;

-- 3.5 denetim_loglari: yalnızca admin (yukarıda ALL verildi, diğerlerine hiçbir şey yok).
-- Audit trigger SECURITY DEFINER olduğundan diğer rollerin randevu/fatura işlemleri yine log yazar.

-- Identity kolonlar (GENERATED ALWAYS AS IDENTITY) için INSERT'te sequence izni
-- GEREKMEZ; PostgreSQL identity değerini tablo sahibi yetkisiyle üretir. Bu yüzden
-- admin dışındaki rollere sequence yetkisi verilmedi.

-- ============================================================================
-- 4. DİNAMİK VERİ MASKELEME GÖRÜNÜMÜ
-- current_user (SET LOCAL ROLE ile belirlenen rol) görünüm içinde de geçerlidir;
-- görünüm sahibi (postgres) üzerinden hastalar okunur, böylece sekreter/analist
-- ham tabloya erişemese de maskeli veriyi görebilir. Fonksiyon tanımlanmaz,
-- tüm maskeleme inline CASE ifadeleriyle yapılır.
-- ============================================================================
DROP VIEW IF EXISTS vw_hasta_dinamik_maske;

CREATE VIEW vw_hasta_dinamik_maske
WITH (security_barrier = true) AS
SELECT
    h.hasta_id,

    -- Ad / Soyad: sekreter açık, analist ilk harf + ***
    CASE
        WHEN pg_has_role(current_user, 'rol_hastane_admin', 'MEMBER')
          OR pg_has_role(current_user, 'rol_doktor', 'MEMBER')
          OR pg_has_role(current_user, 'rol_sekreter', 'MEMBER') THEN h.ad::TEXT
        ELSE left(h.ad, 1) || '***'
    END AS ad,
    CASE
        WHEN pg_has_role(current_user, 'rol_hastane_admin', 'MEMBER')
          OR pg_has_role(current_user, 'rol_doktor', 'MEMBER')
          OR pg_has_role(current_user, 'rol_sekreter', 'MEMBER') THEN h.soyad::TEXT
        ELSE left(h.soyad, 1) || '***'
    END AS soyad,

    -- TC: sekreter ilk 3 + son 2 açık (123******01), analist gizli
    CASE
        WHEN pg_has_role(current_user, 'rol_hastane_admin', 'MEMBER')
          OR pg_has_role(current_user, 'rol_doktor', 'MEMBER') THEN h.tc_kimlik_no::TEXT
        WHEN pg_has_role(current_user, 'rol_sekreter', 'MEMBER')
            THEN left(h.tc_kimlik_no, 3) || '******' || right(h.tc_kimlik_no, 2)
        ELSE '***'
    END AS tc_kimlik_no,

    -- Doğum tarihi: sekreter/analist yalnızca yıl (yılın ilk günü)
    CASE
        WHEN pg_has_role(current_user, 'rol_hastane_admin', 'MEMBER')
          OR pg_has_role(current_user, 'rol_doktor', 'MEMBER') THEN h.dogum_tarihi
        ELSE date_trunc('year', h.dogum_tarihi)::DATE
    END AS dogum_tarihi,

    -- Analiz için açık alanlar
    h.cinsiyet,
    h.kan_grubu,

    -- Telefon: sekreter son 4 hane açık, analist gizli
    CASE
        WHEN pg_has_role(current_user, 'rol_hastane_admin', 'MEMBER')
          OR pg_has_role(current_user, 'rol_doktor', 'MEMBER') THEN h.telefon::TEXT
        WHEN pg_has_role(current_user, 'rol_sekreter', 'MEMBER')
            THEN repeat('*', greatest(length(h.telefon) - 4, 0)) || right(h.telefon, 4)
        ELSE '***'
    END AS telefon,

    -- E-posta: sekreter ilk 2 harf + *** + alan adı, analist gizli
    CASE
        WHEN pg_has_role(current_user, 'rol_hastane_admin', 'MEMBER')
          OR pg_has_role(current_user, 'rol_doktor', 'MEMBER') THEN h.email::TEXT
        WHEN pg_has_role(current_user, 'rol_sekreter', 'MEMBER')
            THEN left(h.email, 2) || '***@' || split_part(h.email, '@', 2)
        ELSE CASE WHEN h.email IS NULL THEN NULL ELSE '***' END
    END AS email,

    -- Adres: sekreter ve analist için tamamen '***'
    CASE
        WHEN pg_has_role(current_user, 'rol_hastane_admin', 'MEMBER')
          OR pg_has_role(current_user, 'rol_doktor', 'MEMBER') THEN h.adres
        ELSE CASE WHEN h.adres IS NULL THEN NULL ELSE '***' END
    END AS adres,

    h.sigorta_turu,
    h.kayit_tarihi
FROM hastalar h;

GRANT SELECT ON vw_hasta_dinamik_maske
    TO rol_hastane_admin, rol_doktor, rol_sekreter, rol_analist;

-- Mehmet'in (02_functions_and_views.sql) maskeli profil görünümü varsa sekreter ve analist okuyabilsin
DO $$
BEGIN
    IF to_regclass('public.vw_hasta_maskeli_profil') IS NOT NULL THEN
        EXECUTE 'GRANT SELECT ON vw_hasta_maskeli_profil TO rol_sekreter, rol_analist';
    END IF;
END
$$;

-- ============================================================================
-- 5. ROW LEVEL SECURITY — muayeneler
-- FORCE kullanılmaz: tablo sahibi/superuser (seed, trigger'lar) RLS'i atlar.
-- Doktor yalnızca kendi randevularına ait muayeneleri görür/yazar;
-- doktor kimliği oturum ayarından gelir: SELECT set_config('app.doktor_id', '3', true)
-- ============================================================================
ALTER TABLE muayeneler ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pol_muayene_admin  ON muayeneler;
DROP POLICY IF EXISTS pol_muayene_doktor ON muayeneler;

CREATE POLICY pol_muayene_admin ON muayeneler
    FOR ALL TO rol_hastane_admin
    USING (true) WITH CHECK (true);

CREATE POLICY pol_muayene_doktor ON muayeneler
    FOR ALL TO rol_doktor
    USING (
        EXISTS (
            SELECT 1 FROM randevular r
            WHERE r.randevu_id = muayeneler.randevu_id
              AND r.doktor_id = NULLIF(current_setting('app.doktor_id', true), '')::INT
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM randevular r
            WHERE r.randevu_id = muayeneler.randevu_id
              AND r.doktor_id = NULLIF(current_setting('app.doktor_id', true), '')::INT
        )
    );

-- ============================================================================
-- 6. DOĞRULAMA ÖRNEKLERİ (psql ile elle çalıştırın)
-- ============================================================================
-- BEGIN; SET LOCAL ROLE rol_sekreter;
--   SELECT tc_kimlik_no FROM hastalar LIMIT 1;                 -- HATA 42501 (permission denied)
--   SELECT hasta_id, ad, tc_kimlik_no, telefon, email, dogum_tarihi
--     FROM vw_hasta_dinamik_maske ORDER BY hasta_id LIMIT 3;   -- 123******01, ******4567, ha***@...
-- ROLLBACK;
-- BEGIN; SET LOCAL ROLE rol_analist;
--   SELECT ad, soyad, tc_kimlik_no, cinsiyet FROM vw_hasta_dinamik_maske LIMIT 3;  -- A***, Y***, ***
--   SELECT * FROM denetim_loglari LIMIT 1;                     -- HATA 42501
-- ROLLBACK;
-- BEGIN; SET LOCAL ROLE rol_doktor; SELECT set_config('app.doktor_id', '1', true);
--   SELECT COUNT(*) FROM muayeneler;                           -- yalnızca doktor 1'in muayeneleri
--   SELECT * FROM faturalar LIMIT 1;                           -- HATA 42501
-- ROLLBACK;
-- BEGIN; SET LOCAL ROLE rol_hastane_admin; SELECT COUNT(*) FROM muayeneler; ROLLBACK;  -- tümü
-- API ile: GET /api/security/probe  (4 rolün tüm problarını otomatik çalıştırır)
