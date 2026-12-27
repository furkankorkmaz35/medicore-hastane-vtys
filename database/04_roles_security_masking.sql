-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 04_roles_security_masking.sql | Issue #7
-- Sorumlu: Ahmet Alperen Aydoğdu (@MoonBorn0 - 242804012)
-- Rol Bazlı Yetkilendirme (RBAC), Dinamik Maskeleme ve Row-Level Security (RLS)
-- ============================================================================

-- 1. Rollerin idempotent oluşturulması (NOLOGIN rol mimarisi)
-- NOLOGIN: Doğrudan giriş yapmazlar; backend bağlantı havuzu işlem başında
-- SET LOCAL ROLE <rol_adi> diyerek bu rollerin yetkilerini geçici üstlenir.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rol_hastane_admin') THEN
        CREATE ROLE rol_hastane_admin NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rol_doktor') THEN
        CREATE ROLE rol_doktor NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rol_sekreter') THEN
        CREATE ROLE rol_sekreter NOLOGIN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rol_analist') THEN
        CREATE ROLE rol_analist NOLOGIN;
    END IF;
END;
$$;

-- 2. Önce PUBLIC üzerindeki tüm varsayılan yetkileri sıkılaştır
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL PROCEDURES IN SCHEMA public FROM PUBLIC;

GRANT USAGE ON SCHEMA public TO rol_hastane_admin, rol_doktor, rol_sekreter, rol_analist;

-- ============================================================================
-- ROL 1: rol_hastane_admin (Tam yetkili sistem yöneticisi — Maskesiz erişim)
-- ============================================================================
GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO rol_hastane_admin;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO rol_hastane_admin;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO rol_hastane_admin;
GRANT EXECUTE ON ALL PROCEDURES IN SCHEMA public TO rol_hastane_admin;

-- ============================================================================
-- ROL 2: rol_doktor (Klinik erişim — Ham hasta TC/tel kapalı, maskeli view açık)
-- ============================================================================
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM rol_doktor;
REVOKE ALL ON ALL PROCEDURES IN SCHEMA public FROM rol_doktor;

GRANT SELECT ON bolumler, doktorlar, randevular, muayeneler, ilaclar, receteler, recete_detaylari
    TO rol_doktor;
GRANT SELECT ON vw_hasta_maskeli_profil, vw_aktif_randevular, vw_doktor_is_yuku,
                vw_kritik_ilac_stogu, vw_hasta_tibbi_ozet
    TO rol_doktor;
GRANT EXECUTE ON FUNCTION fn_doktor_musaitlik_getir(INT, DATE) TO rol_doktor;
GRANT EXECUTE ON PROCEDURE sp_muayene_tamamla_ve_faturala(
    INT, VARCHAR, TEXT, TEXT, INT, VARCHAR, SMALLINT, SMALLINT, INT, NUMERIC
) TO rol_doktor;

-- ============================================================================
-- ROL 3: rol_sekreter (Ön büro — Muayene/reçete KAPALI, hasta verisi MASKELİ)
-- ============================================================================
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM rol_sekreter;
REVOKE ALL ON ALL PROCEDURES IN SCHEMA public FROM rol_sekreter;

GRANT SELECT ON bolumler, doktorlar, randevular, faturalar TO rol_sekreter;
GRANT UPDATE (odeme_durumu, odeme_tarihi) ON faturalar TO rol_sekreter;
-- Yeni hasta kaydı yapabilir ama ham hastalar tablosunu doğrudan SELECT edemez (KVKK maskeleme)
GRANT INSERT ON hastalar TO rol_sekreter;
GRANT USAGE, SELECT ON SEQUENCE hastalar_hasta_id_seq TO rol_sekreter;

GRANT SELECT ON vw_hasta_maskeli_profil, vw_aktif_randevular, vw_bolum_doluluk_ve_gelir, vw_doktor_is_yuku
    TO rol_sekreter;
GRANT EXECUTE ON FUNCTION fn_doktor_musaitlik_getir(INT, DATE) TO rol_sekreter;
GRANT EXECUTE ON PROCEDURE sp_randevu_olustur(INT, INT, DATE, TIME, TEXT, INT) TO rol_sekreter;
GRANT EXECUTE ON PROCEDURE sp_randevu_iptal_et(INT, TEXT) TO rol_sekreter;

-- ============================================================================
-- ROL 4: rol_analist (Salt okunur iş zekâsı / raporlama — Sadece maskeli view'lar)
-- ============================================================================
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM rol_analist;
REVOKE ALL ON ALL PROCEDURES IN SCHEMA public FROM rol_analist;

GRANT SELECT ON vw_hasta_maskeli_profil, vw_bolum_doluluk_ve_gelir, vw_doktor_is_yuku,
                vw_kritik_ilac_stogu, vw_hasta_tibbi_ozet, mv_aylik_bolum_performans
    TO rol_analist;

-- ============================================================================
-- ROW-LEVEL SECURITY (RLS) — Muayeneler tablosunda satır bazlı güvenlik
-- Tablo izni (GRANT SELECT) tek başına tüm satırları açar; RLS ile satır bazlı
-- filtre koyuyoruz: Admin her satırı görür, Doktor ise oturumda app.current_doktor_id
-- tanımlıysa sadece kendi muayene kayıtlarını görebilir.
-- ============================================================================
ALTER TABLE muayeneler ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pol_muayeneler_admin ON muayeneler;
CREATE POLICY pol_muayeneler_admin ON muayeneler
    FOR ALL
    TO rol_hastane_admin
    USING (TRUE)
    WITH CHECK (TRUE);

DROP POLICY IF EXISTS pol_muayeneler_doktor ON muayeneler;
CREATE POLICY pol_muayeneler_doktor ON muayeneler
    FOR SELECT
    TO rol_doktor
    USING (
        NULLIF(current_setting('app.current_doktor_id', true), '') IS NULL
        OR EXISTS (
            SELECT 1
            FROM randevular r
            WHERE r.randevu_id = muayeneler.randevu_id
              AND r.doktor_id = NULLIF(current_setting('app.current_doktor_id', true), '')::INT
        )
    );
