# MediCore — MCBÜ HFTTF Sunum İçeriği & Trello Planı (Issue #10)

Bu belge, **Manisa Celal Bayar Üniversitesi — Hasan Ferdi Turgutlu Teknoloji Fakültesi** resmi sunum şablonuna (8 temel slayt düzeni) birebir uyacak şekilde hazırlanmış slayt metinlerini, tabloları, görsel önerilerini ve Trello pano kurulumunu içerir.

---

## Slayt 1 — Kapak Slaydı
- **Sunum Başlığı:** MediCore — Hastane Yönetim & Randevu Sistemi (PostgreSQL VTYS)
- **Ders:** Veritabanı Yönetim Sistemleri (VTYS)
- **Ekip Üyeleri:**
  - Furkan Korkmaz — `2528002008` (`@furkankorkmaz35`)
  - Ali Polatzada — `242802084` (`@elipoladzade-coder`)
  - Mehmet Uygun — `242804009` (`@MehmetUygun0`)
  - Ahmet Alperen Aydoğdu — `242804012` (`@MoonBorn0`)
  - Oğuz Han Uyar — `242802016` (`@theOguz16`)
- **Fakülte / Bölüm:** Hasan Ferdi Turgutlu Teknoloji Fakültesi — Yazılım Mühendisliği
- **Yıl:** 2026

---

## Slayt 2 — Proje Organizasyonu
1. **Proje Amacı ve Kapsamı**
   1. Poliklinik, doktor, hasta, randevu, muayene, reçete, ilaç stoğu ve faturalama süreçlerinin tek ilişkisel veritabanında yönetimi
   2. KVKK uyumlu veri maskeleme ve rol bazlı yetkilendirme (RBAC + RLS)
2. **Kullanılan Teknoloji Yığını**
   1. **Veritabanı:** PostgreSQL 18 (RDBMS)
   2. **Backend API:** Node.js + Express + `pg` (`SET LOCAL ROLE`)
   3. **Frontend:** React + Vite Yönetim Paneli
   4. **Proje Yönetimi:** GitHub (Public Repo + Issues) & Trello
3. **Ekip Görev Dağılımı & İş Takibi**
   1. Furkan Korkmaz (`2528002008`): Veritabanı Şeması, ER Diyagramı, Normalizasyon (3NF) ve Kısıtlar (`#1–#2`)
   2. Ali Polatzada (`242802084`): 51.600+ Seed Veri Seti, Kurulum Scripti & Express Çekirdek API (`#3–#4`)
   3. Mehmet Uygun (`242804009`): UDF, View, Materialized View & Atomik Stored Procedure (`#5–#6`)
   4. Ahmet Alperen Aydoğdu (`242804012`): 4 Rol (RBAC), Dinamik Maskeleme, RLS & İndeksleme Stratejileri (`#7–#8`)
   5. Oğuz Han Uyar (`242802016`): React Web Ön Yüzü, 34/34 Test, Trello & MCBÜ Sunumu (`#9–#10`)

---

## Slayt 3 — Bölüm Başlığı: Veritabanı Tasarımı & Normalizasyon
- **Alt Başlık:** 10 Varlık · 3NF/BCNF Normalizasyon · 6 Türde 20+ Constraint

---

## Slayt 4 — ER Diyagramı & Veri Bütünlüğü Stratejisi
- **Görsel:** `docs/ER_ve_Normalizasyon_Raporu.md` içindeki 10 varlıklı Mermaid ER diyagramı (PNG/SVG olarak yerleştirilir).
- **Öne Çıkan Noktalar:**
  - **10 Varlık (İster ≥ 6):** `bolumler`, `doktorlar`, `hastalar`, `randevular`, `muayeneler`, `ilaclar`, `receteler`, `recete_detaylari`, `faturalar`, `denetim_loglari`
  - **Normalizasyon:** Reçete-ilaç M:N ayrımı (1NF/2NF), bölüm ve hasta geçişli bağımlılıklarının kaldırılması (3NF/BCNF)
  - **Referans Bütünlüğü:** `ON DELETE RESTRICT` (hasta/doktor/bölüm koruması) + `ON DELETE CASCADE` (reçete detayları)
  - **Çifte Randevu Engeli:** `uq_randevu_doktor_slot_aktif` Partial Unique Index (`WHERE durum <> 'IPTAL'`)
  - **6 Farklı Türde 20+ Constraint:** `PRIMARY KEY`, `FOREIGN KEY`, `UNIQUE`, `NOT NULL`, `CHECK` (TC 11 hane regex, stok ≥ 0, indirim ≤ toplam), `DEFAULT`
  - **Denetim Kaydı:** `trg_randevular_denetim` ve `trg_faturalar_denetim` trigger'ları

---

## Slayt 5 — Sorgu Performansı & `EXPLAIN (ANALYZE, BUFFERS)` Sonuçları
- **Grafik (Sol):** 51.648 randevu, ~36.000 fatura ve 10.000 hasta üzerinde İndeks Öncesi vs İndeks Sonrası çalışma süresi (ms) karşılaştırma çubuk grafiği (`Performans Lab` ekranından canlı ekran görüntüsü).
- **Sağ Metin Maddeleri:**
  - **B-Tree Composite Index** (`doktor_id, randevu_tarihi DESC, durum`): Doktor takvim sorgularında Sequential Scan yerine Index Scan
  - **Partial Index** (`WHERE durum = 'PLANLANDI'`): Yalnızca aktif randevuları indeksleyerek disk alanından %95+ tasarruf
  - **Covering Index (`INCLUDE`)**: Heap erişimi olmadan **Index-Only Scan** ile ciro hesaplama
  - **GIN Trigram (`pg_trgm`)**: 10.000 hasta içinde `%metin%` `ILIKE` aramalarında yüksek hızlanma
  - **Materialized View (`mv_aylik_bolum_performans`)**: Aylık poliklinik raporlarını milisaniye altı sürede sunma

---

## Slayt 6 — Programlanabilir Nesneler ve Güvenlik Matrisi (Tablo Slaydı)

### Tablo 1 — Rol Bazlı Yetkilendirme (RBAC) & Veri Maskeleme Matrisi

| Rol (`PostgreSQL`) | Ham `hastalar` (TC/Tel) | `vw_hasta_maskeli_profil` | `muayeneler` / Reçete | Stored Procedures |
| :--- | :---: | :---: | :---: | :--- |
| **`rol_hastane_admin`** | Açık (`45281930412`) | Açık | Tam Erişim | Tüm SP'ler |
| **`rol_doktor`** | **Kapalı (`42501`)** | Maskeli (`452******12`) | RLS ile Yetkili | `sp_muayene_tamamla_ve_faturala` |
| **`rol_sekreter`** | **Kapalı (`42501`)** | Maskeli (`452******12`) | **Kapalı (`42501`)** | `sp_randevu_olustur`, `sp_randevu_iptal_et` |
| **`rol_analist`** | **Kapalı (`42501`)** | Maskeli (`452******12`) | **Kapalı (`42501`)** | **Kapalı (Salt Okunur)** |

- **Özet:** 6 View + 1 Materialized View · 3 Atomik Stored Procedure · 6 Kullanıcı Tanımlı Fonksiyon (UDF)

---

## Slayt 7 — Canlı Web Uygulaması (React + Vite) Ekran Görüntüleri
- **Üst Menü Canlı Rol Değiştirici:** `SET LOCAL ROLE` ile tek tıkla Admin → Doktor → Sekreter → Analist geçişi
- **5 Ekran:**
  1. **Genel Bakış (Dashboard):** KPI kartları, bölüm gelir grafikleri, kritik ilaç stoğu uyarıları
  2. **Randevu & Muayene:** `fn_doktor_musaitlik_getir` ile canlı slot seçimi, tek tıkla atomik muayene + reçete + stok düşümü + fatura
  3. **Hastalar & Güvenlik:** Maskeli/maskesiz tablo, canlı 4'lü RBAC probe kartları, hatalı TC ile `CHECK` kısıtı testi
  4. **View & Denetim:** 7 görünümün canlı inceleyicisi ve trigger audit logları
  5. **Performans Lab:** Tek tıkla canlı `EXPLAIN ANALYZE` kıyaslama ekranı

---

## Slayt 8 — Kaynakça ve Herkese Açık Proje Bağlantıları
- `[1]` **GitHub Deposu (Public):** https://github.com/furkankorkmaz35/medicore-hastane-vtys
- `[2]` **Trello Görev Panosu (Public):** https://trello.com/b/SLX8Nx1U/medicore-hastane-vtys-projesi
- `[3]` **GitHub Issues (10/10 Kapalı):** https://github.com/furkankorkmaz35/medicore-hastane-vtys/issues
- `[3]` PostgreSQL 18 Resmi Dokümantasyonu: https://www.postgresql.org/docs/current/
- `[4]` Node.js `node-postgres (pg)` Dokümantasyonu: https://node-postgres.com/

---

## Trello Panosu Hızlı Kurulum Listesi
Herkese açık (`Public`) bir Trello panosu açıp aşağıdaki 4 listeyi ve 10 kartı ekleyin:
- **Listeler:** `Backlog` · `In Progress` · `In Review` · `Done`
- **Kartlar (Done):** `#1 ER & Normalizasyon`, `#2 10 Tablo & 20+ Kısıt`, `#3 51.600+ Seed & Kurulum`, `#4 Express + pg API`, `#5 6 UDF & 6 View + MV`, `#6 3 Stored Procedure & Randevu API`, `#7 RBAC, Maskeleme & RLS`, `#8 5 İndeks & EXPLAIN Benchmark`, `#9 React + Vite Web Ön Yüzü`, `#10 MCBÜ Sunumu & Trello`
