-- ============================================================================
-- MediCore - Hastane Yönetim & Randevu Sistemi
-- 05_seed_realistic_data.sql
-- Sorumlu: Ali Polatzada (@elipoladzade-coder - 242802084) | Issue #3
-- Gerçekçi Türkçe veri + Performans testleri için 51.600+ randevu & 10.000 hasta
-- ============================================================================

ALTER TABLE randevular DISABLE TRIGGER trg_randevular_denetim;
ALTER TABLE faturalar DISABLE TRIGGER trg_faturalar_denetim;

-- 1. BÖLÜMLER (8 Poliklinik)
INSERT INTO bolumler (bolum_adi, kat_no, telefon, aktif) VALUES
('Kardiyoloji',                   2, '02363141001', TRUE),
('Dahiliye (İç Hastalıkları)',    1, '02363141002', TRUE),
('Ortopedi ve Travmatoloji',      1, '02363141003', TRUE),
('Nöroloji',                      3, '02363141004', TRUE),
('Göz Hastalıkları',              2, '02363141005', TRUE),
('Kulak Burun Boğaz (KBB)',       2, '02363141006', TRUE),
('Çocuk Sağlığı ve Hastalıkları', 1, '02363141007', TRUE),
('Dermatoloji',                   3, '02363141008', TRUE);

-- 2. DOKTORLAR (16 Doktor - Her bölüme 2 doktor)
INSERT INTO doktorlar (bolum_id, sicil_no, unvan, ad, soyad, telefon, email, muayene_ucreti, aktif, ise_baslama_tarihi) VALUES
(1, 'DR-2026-001', 'Prof. Dr.', 'Selim',   'Karahan',   '05321000001', 'selim.karahan@medicore.com.tr',   1450.00, TRUE, '2018-03-12'),
(1, 'DR-2026-002', 'Uzm. Dr.',  'Zeynep',  'Aksoy',     '05321000002', 'zeynep.aksoy@medicore.com.tr',    1100.00, TRUE, '2021-07-01'),
(2, 'DR-2026-003', 'Doç. Dr.',  'Murat',   'Demirci',   '05321000003', 'murat.demirci@medicore.com.tr',   950.00,  TRUE, '2019-09-15'),
(2, 'DR-2026-004', 'Uzm. Dr.',  'Elif',    'Yalçın',    '05321000004', 'elif.yalcin@medicore.com.tr',     850.00,  TRUE, '2022-01-10'),
(3, 'DR-2026-005', 'Op. Dr.',   'Hakan',   'Çelik',     '05321000005', 'hakan.celik@medicore.com.tr',     1250.00, TRUE, '2017-05-20'),
(3, 'DR-2026-006', 'Op. Dr.',   'Burcu',   'Arslan',    '05321000006', 'burcu.arslan@medicore.com.tr',    1200.00, TRUE, '2020-11-04'),
(4, 'DR-2026-007', 'Prof. Dr.', 'Kemal',   'Öztürk',    '05321000007', 'kemal.ozturk@medicore.com.tr',    1500.00, TRUE, '2016-02-18'),
(4, 'DR-2026-008', 'Uzm. Dr.',  'Deniz',   'Kılıç',     '05321000008', 'deniz.kilic@medicore.com.tr',     1050.00, TRUE, '2023-04-01'),
(5, 'DR-2026-009', 'Op. Dr.',   'Ayşe',    'Şahin',     '05321000009', 'ayse.sahin@medicore.com.tr',      1000.00, TRUE, '2019-06-10'),
(5, 'DR-2026-010', 'Uzm. Dr.',  'Emre',    'Yıldız',    '05321000010', 'emre.yildiz@medicore.com.tr',     900.00,  TRUE, '2022-08-22'),
(6, 'DR-2026-011', 'Op. Dr.',   'Serkan',  'Aydın',     '05321000011', 'serkan.aydin@medicore.com.tr',    980.00,  TRUE, '2020-02-14'),
(6, 'DR-2026-012', 'Uzm. Dr.',  'Merve',   'Koç',       '05321000012', 'merve.koc@medicore.com.tr',       880.00,  TRUE, '2023-01-09'),
(7, 'DR-2026-013', 'Doç. Dr.',  'Fatma',   'Güneş',     '05321000013', 'fatma.gunes@medicore.com.tr',     1050.00, TRUE, '2018-10-03'),
(7, 'DR-2026-014', 'Uzm. Dr.',  'Can',     'Polat',     '05321000014', 'can.polat@medicore.com.tr',       900.00,  TRUE, '2021-09-12'),
(8, 'DR-2026-015', 'Uzm. Dr.',  'Gizem',   'Kurt',      '05321000015', 'gizem.kurt@medicore.com.tr',      920.00,  TRUE, '2020-04-27'),
(8, 'DR-2026-016', 'Uzm. Dr.',  'Tolga',   'Erdoğan',   '05321000016', 'tolga.erdogan@medicore.com.tr',   920.00,  TRUE, '2022-11-15');

-- 3. İLAÇLAR (18 İlaç - Bazıları kritik stok altında olacak şekilde)
INSERT INTO ilaclar (barkod, ilac_adi, etken_madde, birim_fiyat, stok_miktari, kritik_esik, recete_tipi) VALUES
('8699500000001', 'Parol 500 mg Tablet',        'Parasetamol',            78.50,  340, 50, 'NORMAL'),
('8699500000002', 'Augmentin BID 1000 mg',      'Amoksisilin/Klavulanat', 195.00, 14,  30, 'NORMAL'),
('8699500000003', 'Coraspin 100 mg',            'Asetilsalisilik Asit',   64.00,  420, 40, 'NORMAL'),
('8699500000004', 'Beloc ZOK 50 mg',            'Metoprolol Süksinat',    142.00, 18,  25, 'NORMAL'),
('8699500000005', 'Majezik 100 mg',             'Flurbiprofen',           110.00, 210, 35, 'NORMAL'),
('8699500000006', 'Nexium 40 mg',               'Esomeprazol',            215.00, 95,  30, 'NORMAL'),
('8699500000007', 'Nurofen Cold & Flu',         'İbuprofen/Psödoefedrin', 132.00, 9,   25, 'NORMAL'),
('8699500000008', 'Glifor 1000 mg',             'Metformin HCl',          128.00, 180, 40, 'NORMAL'),
('8699500000009', 'Lipitor 20 mg',              'Atorvastatin',           184.00, 11,  20, 'NORMAL'),
('8699500000010', 'Aerius 5 mg',                'Desloratadin',           118.00, 165, 30, 'NORMAL'),
('8699500000011', 'Cipro 500 mg',               'Siprofloksasin',         156.00, 74,  25, 'NORMAL'),
('8699500000012', 'Refresh Tears Göz Damlası',  'Karboksimetilselüloz',   145.00, 6,   20, 'NORMAL'),
('8699500000013', 'Otrivine Burun Spreyi',      'Ksilometazolin',         92.00,  130, 25, 'NORMAL'),
('8699500000014', 'Calpol 120 mg Şurup',        'Parasetamol',            88.00,  22,  30, 'NORMAL'),
('8699500000015', 'Bepanthol Merhem',           'Dekspantenol',           168.00, 145, 25, 'NORMAL'),
('8699500000016', 'Arveles 25 mg',              'Deksketoprofen',         104.00, 260, 35, 'NORMAL'),
('8699500000017', 'Xanax 0.5 mg',               'Alprazolam',             240.00, 12,  15, 'YESIL'),
('8699500000018', 'Deloday 5 mg',               'Desloratadin',           108.00, 190, 30, 'NORMAL');

-- 4. HASTALAR (10.000 Gerçekçi Türkçe Hasta Kaydı)
WITH
adlar AS (
    SELECT ARRAY[
        'Furkan','Mehmet','Ahmet','Oğuz','Emre','Can','Burak','Mustafa','Ali','Yusuf',
        'Ayşe','Fatma','Zeynep','Elif','Merve','Selin','Büşra','Derya','Ece','İrem',
        'Kerem','Arda','Kaan','Onur','Serkan','Hakan','Deniz','Berk','Cem','Tolga',
        'Ceren','Sude','Melis','Gökçe','Aslı','Damla','Nazlı','Pınar','Tuğba','Yasemin'
    ] AS arr
),
soyadlar AS (
    SELECT ARRAY[
        'Korkmaz','Uygun','Aydoğdu','Uyar','Yılmaz','Kaya','Demir','Şahin','Çelik','Yıldız',
        'Yıldırım','Öztürk','Aydın','Özdemir','Arslan','Doğan','Kılıç','Aslan','Çetin','Kara',
        'Koç','Kurt','Özkan','Şimşek','Polat','Özcan','Korkut','Çakır','Erdoğan','Güneş'
    ] AS arr
),
kan_gruplari AS (
    SELECT ARRAY['A+','A-','B+','B-','AB+','AB-','0+','0-'] AS arr
),
sigortalar AS (
    SELECT ARRAY['SGK','SGK','SGK','OZEL','OZEL','YOK'] AS arr
),
ilceler AS (
    SELECT ARRAY['Turgutlu','Yunusemre','Şehzadeler','Akhisar','Salihli','Bornova','Karşıyaka','Konak'] AS arr
)
INSERT INTO hastalar (tc_kimlik_no, ad, soyad, dogum_tarihi, cinsiyet, kan_grubu, telefon, email, adres, sigorta_turu, kayit_tarihi)
SELECT
    (10000000000::BIGINT + g * 7919)::CHAR(11)                                        AS tc_kimlik_no,
    a.arr[1 + (g % array_length(a.arr, 1))]                                           AS ad,
    s.arr[1 + ((g * 7) % array_length(s.arr, 1))]                                     AS soyad,
    DATE '1950-01-01' + ((g * 37) % 24000)                                            AS dogum_tarihi,
    CASE WHEN (g % array_length(a.arr, 1)) BETWEEN 10 AND 19 OR (g % array_length(a.arr, 1)) >= 30 THEN 'K' ELSE 'E' END AS cinsiyet,
    k.arr[1 + (g % array_length(k.arr, 1))]                                           AS kan_grubu,
    '05' || lpad((300000000 + g * 13)::TEXT, 9, '0')                                  AS telefon,
    lower('hasta' || g || '@ornekposta.com')                                          AS email,
    i.arr[1 + (g % array_length(i.arr, 1))] || ' / Manisa'                            AS adres,
    sg.arr[1 + (g % array_length(sg.arr, 1))]                                         AS sigorta_turu,
    CURRENT_TIMESTAMP - ((g % 365) || ' days')::INTERVAL                              AS kayit_tarihi
FROM generate_series(1, 10000) AS g
CROSS JOIN adlar a
CROSS JOIN soyadlar s
CROSS JOIN kan_gruplari k
CROSS JOIN sigortalar sg
CROSS JOIN ilceler i;

-- 5. RANDEVULAR (51.520 geçmiş + 128 güncel/gelecek aktif randevu = 51.648 kayıt)
WITH
sikayetler AS (
    SELECT ARRAY[
        'Göğüs ağrısı ve çarpıntı şikayeti',
        'Yüksek ateş, halsizlik ve eklem ağrısı',
        'Rutin kontrol ve tahlil değerlendirmesi',
        'Diz ve bel bölgesinde hareket kısıtlılığı',
        'Şiddetli baş ağrısı ve baş dönmesi',
        'Görmede bulanıklık ve göz kuruluğu',
        'Boğaz ağrısı ve kulak tıkanıklığı',
        'Alerjik cilt döküntüsü ve kaşıntı',
        'Tansiyon takibi ve ilaç yenileme',
        'Mide yanması ve hazımsızlık'
    ] AS arr
),
slotlar AS (
    SELECT row_number() OVER () AS s_no,
           (TIME '09:00:00' + (s * INTERVAL '30 minutes'))::TIME AS saat
    FROM generate_series(0, 15) AS s
    WHERE (TIME '09:00:00' + (s * INTERVAL '30 minutes'))::TIME NOT IN (TIME '12:00:00', TIME '12:30:00')
)
INSERT INTO randevular (hasta_id, doktor_id, randevu_tarihi, randevu_saati, durum, sikayet, olusturulma_tarihi)
SELECT
    1 + (((d_id * 997 + day_off * 131 + sl.s_no * 37) % 10000))                       AS hasta_id,
    d_id                                                                               AS doktor_id,
    CURRENT_DATE - day_off                                                             AS randevu_tarihi,
    sl.saat                                                                            AS randevu_saati,
    CASE
        WHEN ((d_id + day_off + sl.s_no) % 10) < 7 THEN 'TAMAMLANDI'
        WHEN ((d_id + day_off + sl.s_no) % 10) < 9 THEN 'IPTAL'
        ELSE 'GELMEDI'
    END                                                                                AS durum,
    sk.arr[1 + ((d_id + day_off + sl.s_no) % array_length(sk.arr, 1))]                AS sikayet,
    (CURRENT_DATE - day_off - 3) + sl.saat                                             AS olusturulma_tarihi
FROM generate_series(1, 16) AS d_id
CROSS JOIN generate_series(1, 230) AS day_off
CROSS JOIN slotlar sl
CROSS JOIN sikayetler sk;

-- Bugün ve gelecek 3 gün için 128 aktif (PLANLANDI) randevu
WITH
sikayetler AS (
    SELECT ARRAY[
        'Kontrol muayenesi', 'Çarpıntı ve nefes darlığı', 'Baş ağrısı şikayeti',
        'Göz muayenesi', 'Kan tahlili sonucu değerlendirme', 'Bel ağrısı şikayeti',
        'Alerji kontrolü', 'Boğaz ağrısı ve öksürük'
    ] AS arr
)
INSERT INTO randevular (hasta_id, doktor_id, randevu_tarihi, randevu_saati, durum, sikayet, olusturulma_tarihi)
SELECT
    1 + ((d_id * 53 + day_off * 29 + slot_idx * 17) % 500)                            AS hasta_id,
    d_id                                                                               AS doktor_id,
    CURRENT_DATE + day_off                                                             AS randevu_tarihi,
    (TIME '09:00:00' + (slot_idx * INTERVAL '60 minutes'))::TIME                       AS randevu_saati,
    'PLANLANDI'                                                                        AS durum,
    sk.arr[1 + ((d_id + day_off + slot_idx) % array_length(sk.arr, 1))]               AS sikayet,
    CURRENT_TIMESTAMP - INTERVAL '2 hours'                                             AS olusturulma_tarihi
FROM generate_series(1, 16) AS d_id
CROSS JOIN generate_series(0, 3) AS day_off
CROSS JOIN generate_series(0, 1) AS slot_idx
CROSS JOIN sikayetler sk;

-- 6. MUAYENELER (Tamamlanan tüm randevular için ~36.000 muayene)
WITH tanilar AS (
    SELECT ARRAY[
        'I10|Esansiyel (primer) hipertansiyon',
        'J06.9|Akut üst solunum yolu enfeksiyonu',
        'M54.5|Bel ağrısı (Lumbago)',
        'G43.9|Migren, tanımlanmamış',
        'H52.1|Miyopi ve görme keskinliği azalması',
        'E11.9|Tip 2 diabetes mellitus',
        'K21.9|Gastroözofageal reflü hastalığı',
        'L20.9|Atopik dermatit'
    ] AS arr
)
INSERT INTO muayeneler (randevu_id, tani_kodu, tani_aciklama, doktor_notu, muayene_tarihi)
SELECT
    r.randevu_id,
    split_part(t.arr[1 + (r.randevu_id % array_length(t.arr, 1))], '|', 1)            AS tani_kodu,
    split_part(t.arr[1 + (r.randevu_id % array_length(t.arr, 1))], '|', 2)            AS tani_aciklama,
    'Hasta klinik olarak değerlendirildi. 15 gün sonra kontrol önerildi.'              AS doktor_notu,
    r.randevu_tarihi + r.randevu_saati + INTERVAL '15 minutes'                         AS muayene_tarihi
FROM randevular r
CROSS JOIN tanilar t
WHERE r.durum = 'TAMAMLANDI';

-- 7. REÇETELER ve REÇETE DETAYLARI (Muayenelerin %50'si için ~18.000 reçete)
INSERT INTO receteler (muayene_id, recete_kodu, tarih, gecerlilik_gun)
SELECT
    m.muayene_id,
    'RX-' || to_char(m.muayene_tarihi, 'YYYYMMDD') || '-' || lpad(m.muayene_id::TEXT, 6, '0'),
    m.muayene_tarihi::DATE,
    4
FROM muayeneler m
WHERE m.muayene_id % 2 = 0;

INSERT INTO recete_detaylari (recete_id, ilac_id, dozaj, kullanim_suresi_gun, adet)
SELECT
    rec.recete_id,
    1 + (rec.recete_id % 18)                                                           AS ilac_id,
    CASE WHEN rec.recete_id % 3 = 0 THEN 'Günde 2x1 tok karnına'
         WHEN rec.recete_id % 3 = 1 THEN 'Günde 1x1 sabah aç karnına'
         ELSE 'Günde 3x1 yemeklerden sonra' END                                        AS dozaj,
    7 + (rec.recete_id % 14)                                                           AS kullanim_suresi_gun,
    1 + (rec.recete_id % 2)                                                            AS adet
FROM receteler rec;

-- 8. FATURALAR (Tamamlanan tüm randevular için ~36.000 fatura)
INSERT INTO faturalar (randevu_id, toplam_tutar, sigorta_indirim, odenecek_tutar, odeme_durumu, odeme_tarihi, olusturulma_tarihi)
SELECT
    r.randevu_id,
    d.muayene_ucreti                                                                   AS toplam_tutar,
    CASE h.sigorta_turu
        WHEN 'SGK'  THEN ROUND(d.muayene_ucreti * 0.80, 2)
        WHEN 'OZEL' THEN ROUND(d.muayene_ucreti * 0.65, 2)
        ELSE 0.00
    END                                                                                AS sigorta_indirim,
    d.muayene_ucreti - CASE h.sigorta_turu
        WHEN 'SGK'  THEN ROUND(d.muayene_ucreti * 0.80, 2)
        WHEN 'OZEL' THEN ROUND(d.muayene_ucreti * 0.65, 2)
        ELSE 0.00
    END                                                                                AS odenecek_tutar,
    CASE WHEN r.randevu_id % 10 < 8 THEN 'ODENDI' ELSE 'ODENMEDI' END                  AS odeme_durumu,
    CASE WHEN r.randevu_id % 10 < 8 THEN r.randevu_tarihi + r.randevu_saati + INTERVAL '30 minutes' ELSE NULL END,
    r.randevu_tarihi + r.randevu_saati + INTERVAL '20 minutes'
FROM randevular r
JOIN doktorlar d ON d.doktor_id = r.doktor_id
JOIN hastalar h  ON h.hasta_id = r.hasta_id
WHERE r.durum = 'TAMAMLANDI';

-- Denetim trigger'larını yeniden aktif et ve başlangıç logu yaz
ALTER TABLE randevular ENABLE TRIGGER trg_randevular_denetim;
ALTER TABLE faturalar ENABLE TRIGGER trg_faturalar_denetim;

INSERT INTO denetim_loglari (tablo_adi, islem_tipi, kayit_id, yapan_kullanici, aktif_rol, detay)
VALUES ('randevular', 'INSERT', 1, 'system', 'rol_hastane_admin',
        'Sistem kurulumu tamamlandı: 10.000 hasta, 51.600+ randevu ve ilişkili klinik veriler yüklendi.');

-- Materialized View eklendiyse (Issue #5) otomatik yenile
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_matviews WHERE schemaname = 'public' AND matviewname = 'mv_aylik_bolum_performans') THEN
        EXECUTE 'REFRESH MATERIALIZED VIEW mv_aylik_bolum_performans';
    END IF;
END;
$$;
